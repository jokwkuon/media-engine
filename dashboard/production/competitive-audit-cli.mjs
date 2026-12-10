import {readFileSync} from "node:fs";import {auditCoverage} from "./competitive-audit.mjs";
const path=process.argv[2];if(!path)throw Error("Usage: node production/competitive-audit-cli.mjs INPUT.json");
const x=JSON.parse(readFileSync(path,"utf8"));console.log(JSON.stringify(auditCoverage(x.rows,x.scope),null,2));
