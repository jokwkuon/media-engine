import { createRequire } from 'module'; const { chromium } = createRequire(import.meta.url)('playwright'); import fs from 'fs';
const [,, html, outDir, mode] = process.argv;
const b = await chromium.launch(); const p = await b.newPage({viewport:{width:1080,height:1920}});
await p.goto('file://'+html); await p.evaluate(()=>document.fonts.ready); fs.mkdirSync(outDir,{recursive:true});
const total = await p.evaluate(()=>window.TOTAL);
const list = mode==='stills' ? [0.6,2.5,4.4,6.2,8.0,9.6,11.0,12.6,13.8,16.5] : [...Array(Math.ceil(total*30)).keys()].map(i=>i/30);
let i=0; for(const t of list){ await p.evaluate(t=>window.render(t),t); await p.screenshot({path:`${outDir}/f${String(i++).padStart(5,'0')}.${mode==='stills'?'png':'jpg'}`, ...(mode==='stills'?{}:{type:'jpeg',quality:92})}); }
await b.close(); console.log(i,total);
