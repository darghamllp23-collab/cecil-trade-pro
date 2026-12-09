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
