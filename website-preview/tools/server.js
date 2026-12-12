// Preview server: new landing page locally, everything else proxied to the live site.
const http=require('http'),https=require('https'),fs=require('fs'),path=require('path');
const ROOT=path.join(__dirname,'..','public'),LIVE='qiknet-wifi.web.app';
const T={'.html':'text/html; charset=utf-8','.webp':'image/webp','.png':'image/png','.woff2':'font/woff2','.ico':'image/x-icon','.js':'text/javascript'};
const LOOKUP=process.env.LOOKUP_URL||'https://qiknet-automation.alistairpatsanza4.workers.dev/public/voucher';
http.createServer((q,s)=>{
  const u=q.url.split('?')[0];
  if(u==='/public/voucher'){ // QikNet Assist voucher check -> Worker
    const t=new URL(LOOKUP),m=t.protocol==='https:'?https:http;
    const r=m.request({hostname:t.hostname,port:t.port||undefined,path:t.pathname,method:q.method,headers:{'content-type':'application/json',origin:'http://localhost:4300'}},x=>{s.writeHead(x.statusCode,{'content-type':'application/json'});x.pipe(s)});
    r.on('error',()=>{s.writeHead(503,{'content-type':'application/json'});s.end('{"error":"unavailable"}')});q.pipe(r);return;}
  const f=u==='/'?'index.html':u.slice(1);
  const p=path.join(ROOT,f);
  if((u==='/'||u.startsWith('/assets/')||u.startsWith('/brand/')||u==='/favicon.ico')&&p.startsWith(ROOT)&&fs.existsSync(p)){
    s.writeHead(200,{'content-type':T[path.extname(p)]||'application/octet-stream'});return fs.createReadStream(p).pipe(s);}
  const h={...q.headers,host:LIVE};delete h['accept-encoding'];
  const r=https.request({host:LIVE,path:q.url,method:q.method,headers:h},x=>{s.writeHead(x.statusCode,x.headers);x.pipe(s)});
  r.on('error',e=>{s.writeHead(502);s.end(String(e))});q.pipe(r);
}).listen(process.env.PORT||4300,()=>console.log('preview on http://localhost:'+(process.env.PORT||4300)));
