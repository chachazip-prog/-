const { chromium } = require('playwright');
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:360,height:640},deviceScaleFactor:1});
let bytes=0,err=0;p.on('response',async r=>{try{const bd=await r.body();bytes+=bd.length}catch{}});
p.on('console',m=>{if(m.type()==='error')err++});p.on('pageerror',()=>err++);
const t=Date.now();await p.goto('http://localhost:5191/?lt=8&day=9&v3=1&gender=1',{waitUntil:'networkidle'});await p.waitForTimeout(2000);
console.log(JSON.stringify({bytes,err,ms:Date.now()-t}));await b.close()})();
