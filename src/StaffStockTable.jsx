import React from 'react';
import * as XLSX from 'xlsx-js-style';
import {Download, SlidersHorizontal, RotateCcw, CalendarClock, CalendarRange, EyeOff} from 'lucide-react';
import './StockViewModern.css';
export function dateKey(v){const s=String(v).trim();let m=s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);if(m)return `${m[1]}-${m[2].padStart(2,'0')}-${m[3].padStart(2,'0')}`;m=s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);return m?`${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`:'';}
export const field=(r,k)=>Object.entries(r).find(([a])=>a.trim().toLowerCase()===k.toLowerCase())?.[1]??'';
export const hasValue=v=>v!=null&&String(v).trim()!=='';
export const rowHasDates=(r,dates)=>dates.some(d=>hasValue(r[d]));
export const datesFor=(rows,f={})=>[...new Set(rows.flatMap(r=>Object.keys(r).filter(dateKey)))].filter(d=>rows.some(r=>hasValue(r[d]))).sort((a,b)=>dateKey(b).localeCompare(dateKey(a))).filter(d=>(!f.from||dateKey(d)>=f.from)&&(!f.to||dateKey(d)<=f.to));
export const matchStock=(r,f,dates,get=(r,k)=>field(r,k))=>['Item','SKU','UOM'].every(k=>String(get(r,k)).toLowerCase().includes((f[k]||'').toLowerCase()))&&(!f.hideEmpty||dates.some(d=>Number(r[d])>0))&&(!f.qty||dates.some(d=>r[d]!=null&&String(r[d]).trim()!==''&&Number.isFinite(Number(r[d]))&&(f.qty==='zero'?Number(r[d])===0:f.qty==='positive'?Number(r[d])>0:Number(r[d])<0)));
export function exportStock(rows,dates,branch,get=field){const data=[['Category','Item','SKU','UOM',...dates.map(d=>dateKey(d).split('-').reverse().join('/'))],...rows.map(r=>[r.__section||'',...['Item','SKU','UOM'].map(k=>get(r,k)),...dates.map(d=>r[d]??'')])];const s=XLSX.utils.aoa_to_sheet(data);s['!cols']=[{wch:14},{wch:42},{wch:14},{wch:12},...dates.map(()=>({wch:15}))];for(const a of Object.keys(s).filter(a=>!a.startsWith('!'))){s[a].s={border:Object.fromEntries(['top','bottom','left','right'].map(k=>[k,{style:'thin',color:{rgb:'D5DEE8'}}])),...(a.match(/^[A-Z]+1$/)?{fill:{fgColor:{rgb:'173B55'}},font:{bold:true,color:{rgb:'FFFFFF'}}}:{})};}const b=XLSX.utils.book_new();XLSX.utils.book_append_sheet(b,s,'Stock View');XLSX.writeFile(b,`${branch||'Branch'}-Stock-View.xlsx`);}
/* Recent-first window: newest dates always come first (datesFor sorts newest -> oldest).
   By default only the latest RECENT_DATES are shown so old history does not crowd the front.
   Picking a From/To range or "All dates" reveals older history. */
export const RECENT_DATES=7;
export const isFullHistory=f=>Boolean(f&&(f.allDates||f.from||f.to));
export const recentDates=(dates,f)=>isFullHistory(f)?dates:dates.slice(0,RECENT_DATES);
export default function StockFilters({f,set,download,category=false,onClear,totalDates=0}){
  const change=(k,v)=>set(x=>({...x,[k]:v}));
  const full=isFullHistory(f);
  const active=['Item','SKU','UOM','category','from','to','qty','hideEmpty'].filter(k=>f[k]).length;
  return <section className="dam-refined-filters dsv-filters">
    <div className="dsv-filter-bar">
      <div className="dsv-filter-title"><span className="dsv-filter-icon"><SlidersHorizontal size={18}/></span><div><strong>Stock filters</strong><small>{active?`${active} filter${active===1?'':'s'} active`:'Showing the latest stock first'}</small></div></div>
      <div className="dsv-seg" role="group" aria-label="Date range">
        <button type="button" className={!full?'on':''} onClick={()=>set(x=>({...x,allDates:false,from:'',to:''}))}><CalendarClock size={15}/> Latest {RECENT_DATES} days</button>
        <button type="button" className={f.allDates&&!f.from&&!f.to?'on':''} onClick={()=>set(x=>({...x,allDates:true,from:'',to:''}))}><CalendarRange size={15}/> All dates{totalDates?` (${totalDates})`:''}</button>
      </div>
      <button type="button" className={`dsv-chip ${f.hideEmpty?'on':''}`} aria-pressed={!!f.hideEmpty} onClick={()=>change('hideEmpty',!f.hideEmpty)}><EyeOff size={15}/> Hide items with no recent stock</button>
      <div className="dsv-btn-row">
        <button type="button" className="dsv-btn dsv-btn-ghost" onClick={()=>{set({});onClear?.();}}><RotateCcw size={16}/> Reset</button>
        <button type="button" className="dsv-btn dsv-btn-solid" onClick={download}><Download size={16}/> Download Excel</button>
      </div>
    </div>
    <div className="dam-filter-grid dsv-filter-grid">
      {['Item','SKU','UOM'].map(k=><label key={k}>{k}<input placeholder={`Filter ${k}`} value={f[k]||''} onChange={e=>change(k,e.target.value)}/></label>)}
      {category&&<label>Category<select value={f.category||''} onChange={e=>change('category',e.target.value)}><option value="">All categories</option>{['daily','weekly','bakery'].map(k=><option key={k} value={k}>{k.toUpperCase()}</option>)}</select></label>}
      {['from','to'].map(k=><label key={k}>{k==='from'?'From date':'To date'}<input type="date" value={f[k]||''} onChange={e=>change(k,e.target.value)}/></label>)}
      <label>Quantity<select value={f.qty||''} onChange={e=>change('qty',e.target.value)}><option value="">Any quantity</option><option value="zero">Zero stock</option><option value="positive">Positive</option><option value="negative">Negative</option></select></label>
    </div>
  </section>;
}
