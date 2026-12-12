const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();
 for(const [n,w,h,sf] of [['mobile',390,844,2],['desktop',1440,900,1]]){
  const p=await b.newPage({viewport:{width:w,height:h},deviceScaleFactor:sf});
  const errs=[];p.on('console',m=>m.type()==='error'&&errs.push(m.text()));p.on('pageerror',e=>errs.push(e.message));
  await p.goto('http://localhost:4300/',{waitUntil:'networkidle'});await p.waitForTimeout(500);await p.addStyleTag({content:'.mbuy{display:none!important}'});
  await p.screenshot({path:`/tmp/shots/${n}-full.png`,fullPage:true});
  await p.screenshot({path:`/tmp/shots/${n}-fold.png`});
  console.log(n,'errors:',errs);
  const ov=await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth);console.log('h-overflow',ov);
 }
 await b.close();})();
