'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const match=html.match(/<script id="sati-ultimate-engine">([\\s\\S]*?)<\\/script>/i);

test('Sati ultimate inline JavaScript parses',()=>{
 assert.ok(match,'Sati inline engine must exist');
 assert.doesNotThrow(()=>new vm.Script(match[1],{filename:'sati-ultimate-engine.js'}));
});

test('Sati openPaper has one guarded implementation and no orphaned legacy body',()=>{
 assert.ok(match,'Sati inline engine must exist');
 const start=match[1].indexOf('function openPaper(side){');
 const end=match[1].indexOf('function closePaper(id,price,reason){',start);
 assert.ok(start>=0&&end>start,'openPaper must be declared before closePaper');
 const section=match[1].slice(start,end);
 assert.equal((section.match(/trades\\.unshift\\(t\\)/g)||[]).length,1);
 assert.equal(section.includes("');const sym=lastAnalysisSym||currentSym()"),false);
});
