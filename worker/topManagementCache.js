// BART Delivery Note Page only. In-memory request coalescing; no D1/R2/KV.
const inflight=new Map();
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
const iso=value=>{
 const s=String(value??'').trim().replace(/^'/,'');
 const y=s.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|[T ]\d{2}:\d{2})/);
 const m=s.match(/^(\d{1,2})([\/.-])(\d{1,2})\2(\d{4})(?:$|[T ]\d{2}:\d{2})/);
 let result=y?`${y[1]}-${y[2]}-${y[3]}`:m?`${m[4]}-${m[3].padStart(2,'0')}-${m[1].padStart(2,'0')}`:'';
 // Historical US dates are recoverable only when the second component exceeds 12.
 if(m&&Number(m[3])>12&&Number(m[1])<=12)result=`${m[4]}-${m[1].padStart(2,'0')}-${m[3].padStart(2,'0')}`;
 if(!result||result.startsWith('0000'))return '';
 const d=new Date(result+'T00:00:00Z');
 return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===result?result:'';
};
const number=v=>{const s=String(v??'').replace(/,/g,'').trim();return s!==''&&Number.isFinite(Number(s))?Number(s):null};
function itemsFromCell(cell){return String(cell??'').split('\n').flatMap(line=>{const m=line.match(/^\s*\d+\.\s*([^|]*)\|\s*([^|]*)/);if(!m)return [];const field=k=>{const hit=line.match(new RegExp('(?:^|\\|)\\s*'+k+'\\s*:\\s*([^|]*)','i'));return hit?hit[1].trim():''};return [{sku:m[1].trim(),item:m[2].trim(),uom:field('UOM'),ordered:number(field('ORDERED')),delivered:number(field('DELIVERED'))??number(field('RECEIVED')),quantity:number(field('QTY')),raw:line}];});}
function parse(rows){const out=[];for(const row of rows.slice(1)){const date=iso(row[4]);if(!date)continue;out.push({timestamp:String(row[0]??''),transactionId:String(row[1]??''),branch:String(row[2]??''),deliveryNoteNo:String(row[3]??''),date,supplier:String(row[5]??''),pages:number(row[6]),totalItems:number(row[7]),items:itemsFromCell(row[8]),submittedBy:String(row[9]??''),orderType:String(row[11]??'').trim()||'Uncategorized',savedOcr:String(row[10]??''),originalOcr:rows[0]?.[14]==='Original OCR'?String(row[14]??''):'',receivedTime:rows[0]?.[15]==='Received Time'?String(row[15]??''):''});}return out;}
const once=(key,fn)=>{if(inflight.has(key))return inflight.get(key);const p=Promise.resolve().then(fn).finally(()=>inflight.delete(key));inflight.set(key,p);return p};
// Cache successful reads; coalesce concurrent requests and preserve stale data on errors.
const cache=new Map(), retryAfter=new Map(), generations=new Map();
const TTL=300000, DIR_TTL=600000, SCHEDULE_TTL=120000;
// Existing D1 binding is used only for lightweight invalidation timestamps, not delivery data.
let revisionInit;
async function revisionDB(env){if(!env.DB)return null;if(!revisionInit)revisionInit=env.DB.prepare('CREATE TABLE IF NOT EXISTS delivery_report_revision (cache_key TEXT PRIMARY KEY, revision TEXT NOT NULL)').run().catch(e=>{revisionInit=null;throw e});await revisionInit;return env.DB;}
async function revision(env,key){try{const db=await revisionDB(env);return db?(await db.prepare('SELECT revision FROM delivery_report_revision WHERE cache_key=?').bind(key).first())?.revision||'':'';}catch{return null;}}

export async function invalidateDelivery(env,brand,code,kind='branch'){
 const key=kind==='schedule'?`schedule:${brand}`:`${brand}:${code}`;
 generations.set(key,(generations.get(key)||0)+1);
 const old=cache.get(key);if(old)old.expires=0;
 try{const db=await revisionDB(env);if(db)await db.prepare('INSERT INTO delivery_report_revision(cache_key,revision) VALUES (?,?) ON CONFLICT(cache_key) DO UPDATE SET revision=excluded.revision').bind(key,crypto.randomUUID()).run();}catch(e){console.warn('Delivery report revision unavailable',String(e));}
}
async function cached(env,key,ttl,force,fn){
 const old=cache.get(key), now=Date.now();const rev=key.startsWith('directory:')?'':await revision(env,key);
 if(old&&rev!==null&&old.rev!==rev)old.expires=0;
 if(old&&(!force&&old.expires>now|| (retryAfter.get(key)||0)>now))return {...old.value,stale:old.expires<=now};
 if(!old&&(retryAfter.get(key)||0)>now)throw Error('Google Sheets retry cooldown active');
 return once(key,async()=>{const gen=generations.get(key)||0;try{const value=await fn();cache.set(key,{value,rev,expires:(generations.get(key)||0)===gen?Date.now()+ttl:0});retryAfter.delete(key);return {...value,stale:false};}catch(e){retryAfter.set(key,Date.now()+60000);if(old)return {...old.value,stale:true};throw e;}});
}
export async function cacheAction(path,input,env,deps){
 const brand=String(input.brand||'bart').toLowerCase(),prefix={bart:'B',glor:'G',mooma:'M'}[brand];if(!prefix)return json({success:false,message:'Invalid brand'},400);
 const force=input.force===true;
 const directory=()=>cached(env,'directory:'+brand,DIR_TTL,force&&path.endsWith('/directory'),async()=>({branches:await deps.branches(env,brand)}));
 try{
 if(path.endsWith('/directory')){const d=await directory();return json({success:true,directory:[{brand,branches:d.branches.map(({code,name})=>({code,name}))}],stale:d.stale});}
 if(path.endsWith('/schedule')){const d=await cached(env,'schedule:'+brand,SCHEDULE_TTL,force,async()=>{const rows=await deps.schedule(env,brand);const dates=(rows[0]||[]).map(iso);const values={};for(const row of rows.slice(1)){const code=String(row[0]||'').trim().toUpperCase();if(!code)continue;values[code]={};for(let i=2;i<dates.length;i++){if(!dates[i]||!row[i])continue;const types={};for(const match of String(row[i]).matchAll(/(DRY|FOOD|BAKERY)\s*:\s*(YES|NO)\b/gi))types[match[1].toUpperCase()]=match[2].toUpperCase()==='YES';values[code][dates[i]]=types;}}return {values,updatedAt:new Date().toISOString()};});return json({success:true,...d});}
 if(path.endsWith('/branch')){const code=String(input.branch||'').toUpperCase();if(!new RegExp('^'+prefix+'\\d{3,4}$').test(code))return json({success:false,message:'Invalid branch'},400);
 const d=await cached(env,brand+':'+code,TTL,force,async()=>{const {branches}=await directory();const branch=branches.find(b=>String(b.code).toUpperCase()===code);if(!branch)throw Error('Branch not in brand directory');const sheetId=branch.sheetId||branch.sheet_id;if(!sheetId)throw Error('Spreadsheet ID missing');let rows;try{rows=await deps.read(env,sheetId,"'Delivery Note'!A:P",brand);}catch(e){if(/Unable to parse range/i.test(e.message))rows=[];else throw e;}return {data:{brand,branch:{code:branch.code,name:branch.name},notes:parse(rows),updatedAt:new Date().toISOString()}};});return json({success:true,...d});}
 }catch(e){return json({success:false,message:String(e.message||e)},502);}
 return json({success:false,message:'Unknown operation'},404);
}
