import { createRequire } from 'module'; const { chromium } = createRequire(import.meta.url)('playwright'); import fs from 'fs';
const [,, dir, outDir, mode] = process.argv; const timing = JSON.parse(fs.readFileSync(dir+'/timing.json'));
const b = await chromium.launch(); const p = await b.newPage({viewport:{width:1080,height:1920}});
await p.addInitScript(t=>{window.TIMING=t}, timing); await p.goto('file://'+dir+'/hud.html'); await p.evaluate(()=>document.fonts.ready); fs.mkdirSync(outDir,{recursive:true});
const list = mode==='stills' ? [1.5,4.5,6.0,8.5,11.5,13.6,16.5,19.0,22.0,24.0,26.0,28.2,30.5,33.5,35.0,36.5] : [...Array(Math.ceil(timing.total*30)).keys()].map(i=>i/30);
let i=0; for(const t of list){ await p.evaluate(t=>window.render(t),t); await p.screenshot({path:`${outDir}/f${String(i++).padStart(5,'0')}.${mode==='stills'?'png':'jpg'}`, ...(mode==='stills'?{}:{type:'jpeg',quality:92})}); }
await b.close(); console.log(i);
