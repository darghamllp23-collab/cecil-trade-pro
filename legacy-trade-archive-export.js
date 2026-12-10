(function(){
'use strict';
const LEGACY_KEY='gold.term.demo.v2';
const read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback}catch(_){return fallback}};
function mergeHistory(a,b){
 const map=new Map();
 for(const h of [...(Array.isArray(a)?a:[]),...(Array.isArray(b)?b:[])]){
  if(!h||typeof h!=='object')continue;
  const key=h.uid!=null?String(h.uid):[h.id,h.t0,h.t1,h.entry,h.exit,h.pnl].join('|');
  map.set(key,h);
 }
 return [...map.values()].sort((x,y)=>Number(x.t1||0)-Number(y.t1||0));
}
function convert(history,positions){
 const groups=new Map(),pos=Array.isArray(positions)?positions:[];
 for(const h of history){const key=[h.sym??'',h.id??'',h.t0??''].join('|');if(!groups.has(key))groups.set(key,[]);groups.get(key).push(h)}
 const out=[],used=new Set();
 for(const [key,items] of groups){
  const parts=items.slice().sort((a,b)=>Number(a.t1||0)-Number(b.t1||0)),first=parts[0],last=parts[parts.length-1];
  const open=pos.find(p=>p&&String(p.id)===String(first.id)&&String(p.t)===String(first.t0));if(open)used.add(open);
  const size=parts.reduce((sum,x)=>sum+(Number(x.size)||0),0),total=parts.reduce((max,x)=>Math.max(max,Number(x.size0)||0),size);
  out.push({
   id:'legacy:'+key,sym:first.sym,side:Number(first.dir)===1?'BUY':Number(first.dir)===-1?'SELL':String(first.dir??'—'),
   entry:first.entry,exit:size?parts.reduce((sum,x)=>sum+(Number(x.exit)||0)*(Number(x.size)||0),0)/size:null,
   qty:total,remainingQty:open?Number(open.size)||0:0,stop:last.slInit??last.sl,target:last.tpInit??last.tp,
   riskMoney:last.riskUsd,openedAt:first.t0,closedAt:open?null:last.t1,tf:last.tf??'—',
   status:open?'OPEN':'CLOSED',pnl:parts.reduce((sum,x)=>sum+(Number(x.pnl)||0),0),
   reason:parts.map(x=>x.reason).filter(Boolean).join(' / ')||'—',
   legacyDetails:{source:last.src??(last.bot?'bot':'manual'),bot:last.bot??null,leverage:last.lev??null,
    partialClosures:parts.length,events:parts.flatMap(x=>Array.isArray(x.ev)?x.ev:[]),path:last.path??null,
    mfe:last.mfe??null,mae:last.mae??null,history:parts}
  });
 }
 for(const p of pos){if(!p||used.has(p))continue;const key=[p.sym??'',p.id??'',p.t??''].join('|');out.push({
  id:'legacy-open:'+key,sym:p.sym,side:Number(p.dir)===1?'BUY':Number(p.dir)===-1?'SELL':String(p.dir??'—'),
  entry:p.entry,qty:Number(p.size0)||Number(p.size)||0,remainingQty:Number(p.size)||0,stop:p.slInit??p.sl,
  target:p.tpInit??p.tp,riskMoney:p.riskUsd,openedAt:p.t,closedAt:null,tf:p.tf??'—',
  status:'OPEN',pnl:null,reason:'لا تزال الصفقة مفتوحة في الأرشيف القديم',
  legacyDetails:{source:p.src??(p.bot?'bot':'manual'),bot:p.bot??null,leverage:p.lev??null,events:p.ev??[],path:p.path??null,mfe:p.mfe??null,mae:p.mae??null,openPosition:p}
 })}
 return out;
}
function readIndexedDb(){
 if(!window.indexedDB)return Promise.resolve([]);
 return new Promise(resolve=>{
  let req;try{req=indexedDB.open('gold.term.trades')}catch(_){resolve([]);return}
  req.onerror=()=>resolve([]);
  req.onsuccess=()=>{
   const db=req.result;if(!db.objectStoreNames.contains('hist')){db.close();resolve([]);return}
   try{const tx=db.transaction('hist','readonly'),get=tx.objectStore('hist').getAll();
    get.onsuccess=()=>{const rows=Array.isArray(get.result)?get.result:[];db.close();resolve(rows)};
    get.onerror=()=>{db.close();resolve([])};
   }catch(_){db.close();resolve([])}
  };
 });
}
async function exportAll(){
 const btn=document.getElementById('legacyTradeArchiveBtn');
 try{
  btn.disabled=true;btn.textContent='جارٍ جمع الأرشيف…';
  const state=read(LEGACY_KEY,{})||{},indexed=await readIndexedDb();
  const history=mergeHistory(state.hist,indexed),positions=Array.isArray(state.pos)?state.pos:[];
  const oldTrades=convert(history,positions);
  const paperTrades=read('sati.paper.trades.v1',[]);
  const payload={
   format:'cecil-trade-paper-archive',version:1,exportedAt:new Date().toISOString(),sourceOrigin:location.origin,
   account:read('sati.paper.account.v1',{balance:state.bal??state.start??10000,initial:state.start??10000}),
   trades:[...paperTrades,...oldTrades],journal:read('sati.paper.journal.v1',[]),
   reports:read('sati.expert.reports.v1',[]),lessons:read('sati.expert.lessons.v1',[]),
   legacyDemo:{balance:state.bal??null,startingBalance:state.start??null,history,positions}
  };
  const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download='cecil-trade-archive-'+location.hostname+'-'+new Date().toISOString().slice(0,10)+'.json';
  document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
  btn.textContent='تم تصدير '+payload.trades.length+' صفقة';
  const note=document.getElementById('legacyTradeArchiveNote');if(note)note.textContent='تم جمع سجل هذا النطاق، بما فيه أرشيف IndexedDB القديم.';
 }catch(error){btn.textContent='فشل التصدير';const note=document.getElementById('legacyTradeArchiveNote');if(note)note.textContent=error?.message||String(error)}
 finally{setTimeout(()=>{if(btn){btn.disabled=false;btn.textContent='تصدير أرشيف الصفقات من هذا الرابط'}},4000)}
}
function boot(){
 if(document.getElementById('legacyTradeArchiveBtn'))return;
 const box=document.createElement('div');box.id='legacyTradeArchiveDock';
 box.style.cssText='position:fixed;bottom:14px;right:14px;z-index:2147483000;display:flex;flex-direction:column;gap:6px;max-width:min(92vw,360px);font:13px system-ui';
 const button=document.createElement('button');button.id='legacyTradeArchiveBtn';button.type='button';
 button.textContent='تصدير أرشيف الصفقات من هذا الرابط';
 button.style.cssText='border:1px solid #b88a32;border-radius:10px;padding:12px 15px;background:#c79b42;color:#17120a;font-weight:700;box-shadow:0 5px 22px #0008';
 button.addEventListener('click',exportAll);
 const note=document.createElement('div');note.id='legacyTradeArchiveNote';note.textContent='يجمع صفقات الحساب التجريبي القديمة وسجل IndexedDB.';
 note.style.cssText='padding:8px 10px;border-radius:8px;background:#111c2b;color:#e5edf7;box-shadow:0 3px 15px #0007';
 box.append(button,note);document.body.appendChild(box);
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();