const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();
for (const w of [360,390,430,768,1024,1440]){
 const p=await b.newPage({viewport:{width:w,height:w<700?800:900},deviceScaleFactor:1});
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto('http://localhost:4300/',{waitUntil:'networkidle'});
 await p.addStyleTag({content:'.rv{opacity:1!important;transform:none!important}.tag-c{opacity:1!important;transform:none!important;animation:none!important}.mb,.qa-say{display:none!important}'});
 await p.waitForTimeout(400);
 await p.screenshot({path:`/tmp/shots/w${w}.png`,fullPage:true});
 const ov=await p.evaluate(()=>{const bad=[];document.querySelectorAll('body *').forEach(e=>{const r=e.getBoundingClientRect();if(r.right>innerWidth+1&&!e.closest('.rail'))bad.push(e.className||e.tagName)});return bad.slice(0,5)});
 console.log(w,'overflow:',ov,'errors:',errs.length);
 await p.close();}
await b.close();})();
