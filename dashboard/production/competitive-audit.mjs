// Offline aggregate coverage audit. No scraping, no outreach, no inference of spend/profit.
const count=x=>Number.isInteger(x)&&x>=0;
const date=x=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
export function auditCoverage(rows,{asOf,requiredPlatforms,maxAgeDays=14}){
 if(!Array.isArray(rows)||!date(asOf)||!Array.isArray(requiredPlatforms)||!requiredPlatforms.length||requiredPlatforms.some(p=>typeof p!=="string"||!p)||new Set(requiredPlatforms).size!==requiredPlatforms.length||!Number.isInteger(maxAgeDays)||maxAgeDays<1)throw Error("explicit audit scope required");
 const seen=new Set(),platforms=[];
 for(const row of rows){
  if(!row||typeof row.platform!=="string"||seen.has(row.platform)||![row.observations,row.competitors,row.with_views,row.with_likes,row.with_saves].every(count)||[row.competitors,row.with_views,row.with_likes,row.with_saves].some(n=>n>row.observations)||!date(row.oldest_observed)||!date(row.newest_observed)||row.oldest_observed>row.newest_observed||row.newest_observed>asOf)throw Error("invalid or duplicate coverage row");
  seen.add(row.platform);
  const age=(Date.parse(asOf)-Date.parse(row.oldest_observed))/86400000;
  const newestAge=(Date.parse(asOf)-Date.parse(row.newest_observed))/86400000;
  platforms.push({platform:row.platform,observations:row.observations,competitors:row.competitors,oldestAgeDays:age,newestAgeDays:newestAge,status:row.observations===0?"empty":newestAge>maxAgeDays?"stale":age>maxAgeDays?"mixed-age":"recent",coverage:Object.fromEntries(["views","likes","saves"].map(k=>[k,row.observations?row["with_"+k]/row.observations:null]))});
 }
 for(const p of requiredPlatforms)if(!seen.has(p))platforms.push({platform:p,status:"unknown",observations:null,competitors:null,coverage:{views:null,likes:null,saves:null}});
 return {asOf,maxAgeDays,platforms,complete:requiredPlatforms.every(p=>platforms.some(x=>x.platform===p&&x.status==="recent"&&Object.values(x.coverage).every(v=>v===1))),unsupportedConclusions:["advertising spend","profitability","conversion rate","market share","customer willingness to pay"],next:"Refresh stale/missing sources through approved access; compare only comparable observed formats."};
}
