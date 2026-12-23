// Archive blocks retain the original date headings and complete effective cell values.
function sectionHeading(row) {
  const text=(row||[]).map(v=>String(v??'').normalize('NFKC').replace(/[\u200B-\u200D\uFEFF]/g,'').replace(/[\s_–—-]+/g,' ').trim()).join(' ');
  const m=text.match(/\b(DAILY|WEEKLY|BAKERY)\s+ITEMS?\b/i);
  return m ? m[1].toUpperCase()+' ITEM' : '';
}
// Existing Stocks layout: daily products precede the first weekly/bakery heading.
function implicitDaily(rows) {
  const first=rows.findIndex(r=>sectionHeading(r));
  return first>=0 && sectionHeading(rows[first])!=='DAILY ITEM' && rows.slice(0,first).some(r=>r?.[0]&&r?.[1]&&!/^(SKU|UOM)$/i.test(String(r[1]).trim()));
}
export function productRows(rows, archived=false) {
  let section=!archived&&implicitDaily(rows)?'DAILY ITEM':'UNCATEGORIZED'; const result=[];
  for(let i=archived?1:0;i<rows.length;i++){
    const r=rows[i]||[], name=String(r[0]??'').trim(), sku=String(r[1]??'').trim().replace(/\s+/g,' ').toUpperCase();
    if(archived){if(name==='ARCHIVE HEADER') {section=String(r[2]);continue;} if(rows[i-1]?.[0]!=='ARCHIVE HEADER')continue;}
    else {const heading=sectionHeading(r);if(heading){section=heading;continue;}}
    if(!name||!sku||sku==='-'||/^(ITEM(?: NAME)?|PRODUCT(?: NAME)?|TOTAL|SKU|SUBTOTAL)$/i.test(name)||/^(SKU|UOM)$/i.test(sku))continue;
    result.push({index:i,item:name,sku,uom:String(r[2]??''),section});
  }return result;
}
const cell=v=>v===undefined||v===null||v===''?{}:{userEnteredValue:typeof v==='number'?{numberValue:v}:typeof v==='boolean'?{boolValue:v}:{stringValue:String(v)}};
const row=r=>({values:r.map(cell)});
const del=(id,i,n=1)=>({deleteDimension:{range:{sheetId:id,dimension:'ROWS',startIndex:i,endIndex:i+n}}});
const put=(id,i,r)=>({updateCells:{start:{sheetId:id,rowIndex:i,columnIndex:0},rows:[row(r)],fields:'userEnteredValue'}});
const insert=(id,i)=>({insertDimension:{range:{sheetId:id,dimension:'ROWS',startIndex:i,endIndex:i+1},inheritFromBefore:true}});
export function planProducts({stock,archive,stockId,archiveId,stockGrid,archiveGrid,mode,skus,item}){
  const active=productRows(stock), removed=productRows(archive,true), requests=[]; let count=0;
  if(!stock[0]||!active.length && !stock.some(r=>sectionHeading(r)))throw Error('Unrecognized Stocks layout. No changes made.');
  if(archive.length && archive[0]?.[0]!=='DAM PRODUCT ARCHIVE v1')throw Error('Existing Deleted products tab has an unknown layout. No changes made.');
  if(mode==='remove'){
    const matches=active.filter(p=>skus.includes(p.sku)); if(!matches.length)return {requests,count};
    const width=Math.max(3,...stock.map(r=>r.length));
    if(archiveId===null){archiveId=197426503;requests.push({addSheet:{properties:{sheetId:archiveId,title:'Deleted products',gridProperties:{columnCount:Math.max(26,width),rowCount:1000,frozenRowCount:1}}}});}
    else if(width>archiveGrid.columnCount)requests.push({appendDimension:{sheetId:archiveId,dimension:'COLUMNS',length:width-archiveGrid.columnCount}});
    const blocks=archive.length?[]:[row(['DAM PRODUCT ARCHIVE v1','SKU','Section / UOM','Historical date columns'])];
    for(const p of matches){blocks.push(row(['ARCHIVE HEADER',p.sku,p.section,...stock[0].slice(3)]),row(stock[p.index]));}
    requests.push({appendCells:{sheetId:archiveId,rows:blocks,fields:'userEnteredValue'}});
    for(const p of matches.sort((a,b)=>b.index-a.index))requests.push(del(stockId,p.index));
    count=matches.length;
  }else if(mode==='restore'||mode==='add'){
    if(mode==='add'&&removed.some(p=>p.sku===item.sku))throw Error('SKU is archived. Use Restore Products instead.');
    const targets=mode==='add'?[{...item,section:item.section}]:removed.filter(p=>skus.includes(p.sku));
    const inserts=[];const seen=new Set(active.map(p=>p.sku+'|'+p.section));
    for(const p of targets){
      const key=p.sku+'|'+p.section;
      if(mode==='add'&&active.some(x=>x.sku===p.sku||x.item.toUpperCase()===p.item.toUpperCase())){if(active.some(x=>x.sku===p.sku&&x.item===p.item&&x.uom===p.uom&&x.section===p.section))continue;throw Error('Conflicting active SKU or item name.');}
      if(seen.has(key))throw Error('Active or duplicate archived SKU in the same section; review manually.');seen.add(key);
      const sectionIndex=stock.findIndex(r=>sectionHeading(r)===p.section);
      const implicitIndex=sectionIndex<0&&p.section==='DAILY ITEM'&&implicitDaily(stock)?active.find(x=>x.section==='DAILY ITEM')?.index:undefined;
      if(sectionIndex<0&&implicitIndex===undefined)throw Error('Target section missing: '+p.section);
      const firstProduct=active.find(x=>x.section===p.section && (sectionIndex<0||x.index>sectionIndex));
      const targetIndex=firstProduct?firstProduct.index+1:sectionIndex>=0?sectionIndex+1:implicitIndex;
      let values=[p.item,p.sku,p.uom];
      if(mode==='restore'){
        const source=archive[p.index], headers=archive[p.index-1]; values=source.slice(0,3);
        for(let c=3;c<source.length;c++){if(source[c]===''||source[c]==null)continue;const h=headers[c];const matches=stock[0].map((v,i)=>i>=3&&v===h?i:-1).filter(i=>i>=0);if(h==null||h===''||matches.length!==1)throw Error('Historical date column missing or ambiguous; archive retained.');values[matches[0]]=source[c];}
        values=Array.from(values,v=>v??'');
      }
      inserts.push({index:targetIndex,values,p});
    }
    for(const x of inserts.sort((a,b)=>b.index-a.index)){
      requests.push(insert(stockId,x.index),put(stockId,x.index,x.values));
      const range={sheetId:stockId,startRowIndex:x.index,endRowIndex:x.index+1,startColumnIndex:3,endColumnIndex:stockGrid.columnCount};
      if(range.endColumnIndex>3)requests.push({repeatCell:{range,cell:{userEnteredFormat:{numberFormat:{type:'NUMBER',pattern:'0.##########'}}},fields:'userEnteredFormat.numberFormat'}});
      // Empty sections may inherit header fill; clear it without changing values.
      if(!active.some(p=>p.section===x.p.section))requests.push({repeatCell:{range:{sheetId:stockId,startRowIndex:x.index,endRowIndex:x.index+1,startColumnIndex:0,endColumnIndex:stockGrid.columnCount},cell:{userEnteredFormat:{backgroundColor:{red:1,green:1,blue:1},textFormat:{bold:false}}},fields:'userEnteredFormat.backgroundColor,userEnteredFormat.backgroundColorStyle,userEnteredFormat.textFormat.bold'}});
    }
    if(mode==='restore')for(const x of inserts.sort((a,b)=>b.p.index-a.p.index))requests.push(del(archiveId,x.p.index-1,2));
    count=inserts.length;
  }else throw Error('Invalid operation');
  return {requests,count};
}
