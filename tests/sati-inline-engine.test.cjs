'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const tag='<script id="sati-ultimate-engine">';
const tagStart=html.indexOf(tag);
const bodyStart=tagStart+tag.length;
const bodyEnd=html.indexOf('</script>',bodyStart);
const source=tagStart>=0&&bodyEnd>=0?html.slice(bodyStart,bodyEnd):'';

test('Sati ultimate inline JavaScript parses',()=>{
 assert.ok(tagStart>=0&&bodyEnd>=0,'Sati inline engine must exist');
 assert.doesNotThrow(()=>new vm.Script(source,{filename:'sati-ultimate-engine.js'}));
});

test('Sati openPaper has one guarded implementation and no orphaned legacy body',()=>{
 const start=source.indexOf('function openPaper(side){');
 const end=source.indexOf('function closePaper(id,price,reason){',start);
 assert.ok(start>=0&&end>start,'openPaper must be declared before closePaper');
 const section=source.slice(start,end);
 assert.equal(section.split('function openPaper(side){').length-1,1);
 assert.equal(section.split('trades.unshift(t)').length-1,1);
 assert.equal(section.includes("');const sym=lastAnalysisSym||currentSym()"),false);
});

test('Sati inline engine boots and publishes the terminal data API',()=>{
 const fakeWindow={};
 const listeners=[];
 const context={
  window:fakeWindow,
  document:{
   readyState:'loading',
   getElementById:()=>null,
   addEventListener:(...args)=>listeners.push(args)
  },
  localStorage:{getItem:()=>null,setItem:()=>{}},
  console:{error:()=>{}}
 };
 assert.doesNotThrow(()=>vm.runInNewContext(source,context,{filename:'sati-ultimate-engine.js'}));
 assert.equal(typeof fakeWindow.__SATI_TERMINAL__?.getBars,'function');
 assert.equal(typeof fakeWindow.__SATI_TERMINAL__?.currentSym,'function');
 assert.equal(typeof fakeWindow.__SATI_TERMINAL__?.currentTf,'function');
 assert.equal(typeof fakeWindow.__SATI_TERMINAL__?.runBacktest,'function');
 assert.ok(listeners.some(([name])=>name==='DOMContentLoaded'));
});
