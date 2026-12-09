'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const accounting=require('../sati-paper-accounting.js');
test('classifies wins, losses and cent-rounded break-even',()=>{
 assert.equal(accounting.classify(1.25),'WIN');
 assert.equal(accounting.classify(-1.25),'LOSS');
 for(const value of [0,0.0049,-0.0049,0.005,-0.005])assert.equal(accounting.classify(value),'BREAKEVEN');
 assert.equal(accounting.classify(Number.NaN),'UNKNOWN');
});
test('excludes break-even trades from the win-rate denominator',()=>{
 const s=accounting.summarize([{pnl:2},{pnl:-1},{pnl:0},{pnl:0.004}]);
 assert.equal(s.wins,1);assert.equal(s.losses,1);assert.equal(s.breakeven,2);
 assert.equal(s.decided,2);assert.equal(s.winRate,50);
 assert.equal(s.grossWin,2);assert.equal(s.grossLoss,1);assert.equal(s.profitFactor,2);
 assert.ok(Math.abs(s.net-1.004)<1e-12);
});
test('returns no win rate or profit factor for break-even-only samples',()=>{
 const s=accounting.summarize([{pnl:0},{pnl:-0.003}]);
 assert.equal(s.breakeven,2);assert.equal(s.decided,0);assert.equal(s.winRate,null);assert.equal(s.profitFactor,null);
});
test('classifies net P&L after costs',()=>{
 assert.equal(accounting.classify(-0.10),'LOSS');assert.equal(accounting.classify(0.10),'WIN');
});

test('detects live stop and target triggers for both directions',()=>{
 assert.deepEqual(accounting.quoteExit({side:'BUY',stop:95,target:110},94),{price:95,reason:'وقف الخسارة (سعر حي)'});
 assert.deepEqual(accounting.quoteExit({side:'BUY',stop:95,target:110},111),{price:110,reason:'تحقق الهدف (سعر حي)'});
 assert.deepEqual(accounting.quoteExit({side:'SELL',stop:105,target:90},106),{price:105,reason:'وقف الخسارة (سعر حي)'});
 assert.deepEqual(accounting.quoteExit({side:'SELL',stop:105,target:90},89),{price:90,reason:'تحقق الهدف (سعر حي)'});
});
test('does not trigger live exits when price remains between stop and target',()=>{
 assert.equal(accounting.quoteExit({side:'BUY',stop:95,target:110},100),null);
 assert.equal(accounting.quoteExit({side:'SELL',stop:105,target:90},100),null);
 assert.equal(accounting.quoteExit({side:'BUY',stop:95,target:110},Number.NaN),null);
});

test('validates timestamp freshness independently of response receipt time',()=>{
 assert.equal(accounting.isFreshTimestamp(100000,190000,90000),true);
 assert.equal(accounting.isFreshTimestamp(100000,190001,90000),false);
 assert.equal(accounting.isFreshTimestamp(105000,100000,90000),true);
 assert.equal(accounting.isFreshTimestamp(105001,100000,90000),false);
 assert.equal(accounting.isFreshTimestamp(0,100000,90000),false);
 assert.equal(accounting.isFreshTimestamp(Number.NaN,100000,90000),false);
});
