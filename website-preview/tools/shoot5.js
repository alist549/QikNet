const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:390,height:844},deviceScaleFactor:1});
const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('http://localhost:4300/',{waitUntil:'networkidle'});await p.waitForTimeout(1500);
await p.click('.qa-hit',{force:true});await p.waitForTimeout(1800);
await p.click('.qa-chips button:has-text("How do I pay?")');await p.waitForTimeout(1200);
await p.screenshot({path:'/tmp/shots/b-chat.png'});
console.log('open',await p.evaluate(()=>!document.querySelector('.qa').hidden),errs);await b.close();})();
