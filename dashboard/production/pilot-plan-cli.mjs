import {readFileSync} from "node:fs";import {planPilot} from "./pilot-plan.mjs";
const path=process.argv[2];if(!path)throw Error("Usage: node production/pilot-plan-cli.mjs INPUT.json");console.log(JSON.stringify(planPilot(JSON.parse(readFileSync(path,"utf8"))),null,2));
