/* Cecil Trade Pro — paper-trade P&L classification. Net P&L is classified after fees. */
(function (root, factory) {
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.SatiPaperAccounting=api;
})(typeof window!=='undefined'?window:globalThis,function(){
 'use strict';
 const EPSILON=0.005;
 function classify(value){
  const pnl=Number(value);
  if(!Number.isFinite(pnl))return 'UNKNOWN';
  if(pnl>EPSILON)return 'WIN';
  if(pnl< -EPSILON)return 'LOSS';
  return 'BREAKEVEN';
 }
 function summarize(rows){
  const result={wins:0,losses:0,breakeven:0,unknown:0,decided:0,net:0,grossWin:0,grossLoss:0,winRate:null,profitFactor:null};
  for(const row of Array.isArray(rows)?rows:[]){
   const pnl=Number(row&&row.pnl),outcome=classify(pnl);
   if(outcome==='UNKNOWN'){result.unknown++;continue;}
   result.net+=pnl;
   if(outcome==='WIN'){result.wins++;result.grossWin+=pnl;}
   else if(outcome==='LOSS'){result.losses++;result.grossLoss+=Math.abs(pnl);}
   else result.breakeven++;
  }
  result.decided=result.wins+result.losses;
  result.winRate=result.decided?result.wins/result.decided*100:null;
  result.profitFactor=result.grossLoss>0?result.grossWin/result.grossLoss:(result.grossWin>0?Infinity:null);
  return result;
 }
 return Object.freeze({EPSILON,classify,summarize});
});
