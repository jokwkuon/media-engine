import { createRequire } from 'module'; const { chromium } = createRequire(import.meta.url)('playwright');
import fs from 'fs';
const [,, dir, outDir, mode] = process.argv;
const timing = JSON.parse(fs.readFileSync(dir+'/timing.json'));
const b = await chromium.launch(); const p = await b.newPage({viewport:{width:1080,height:1920},deviceScaleFactor:1});
await p.addInitScript(([t,s])=>{window.TIMING=t;window.STYLE=s}, [timing, process.env.STYLE||'colour']);
await p.goto('file://'+dir+'/'+(process.env.HTML||'index.html')); await p.evaluate(()=>document.fonts.ready);
fs.mkdirSync(outDir,{recursive:true});
const times = mode==="stills" ? [0.3,1.5,2.9,4.5,7.5,11.2,12.3,14.5,17.5,20.5,22.6,24.0,26.6,28.6,30.0,32.0] : null;
const fps=30, N=Math.ceil(timing.total*fps);
const list = times ?? [...Array(N).keys()].map(i=>i/fps);
let i=0; for (const t of list){ await p.evaluate(t=>window.render(t), t); await p.screenshot({path:`${outDir}/f${String(i++).padStart(5,'0')}.${times?'png':'jpg'}`, ...(times?{}:{type:'jpeg',quality:92})}); }
await b.close(); console.log('frames',i, 'total', timing.total);
