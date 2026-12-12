const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();
for (const [w,h] of [[390,844],[1440,900]]){
const p=await b.newPage({viewport:{width:w,height:h},deviceScaleFactor:w<500?2:1});
const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('http://localhost:4300/',{waitUntil:'networkidle'});await p.waitForTimeout(2500);
await p.screenshot({path:`/tmp/shots/b${w}-1.png`});
await p.evaluate(()=>{const r=document.querySelector('.steps').getBoundingClientRect();scrollBy(0,r.bottom-innerHeight+150)});await p.waitForTimeout(2500);
await p.screenshot({path:`/tmp/shots/b${w}-2.png`});
await p.evaluate(()=>{const r=document.querySelector('#starlink h2').getBoundingClientRect();scrollBy(0,r.top-200)});await p.waitForTimeout(2500);
await p.screenshot({path:`/tmp/shots/b${w}-3.png`});
console.log(w,errs);await p.close();}
await b.close();})();
