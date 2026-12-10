import {readFileSync} from "node:fs";
import {validateStyleBible,evaluateCreative} from "./reference-benchmark.mjs";
const [mode,path]=process.argv.slice(2);
if(!path||!["style","evaluate"].includes(mode)){console.error("Usage: reference-benchmark-cli.mjs style|evaluate file.json");process.exit(1)}
const x=JSON.parse(readFileSync(path,"utf8"));
console.log(JSON.stringify(mode==="style"?validateStyleBible(x):evaluateCreative(x.plan,x.runs),null,2));
