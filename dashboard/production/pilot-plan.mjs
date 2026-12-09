// Private, offline outcome-service pilot planning. No network, scraping, lead harvesting, or outreach.
const text=x=>typeof x==="string"&&x.trim().length>0&&x.length<=2000;
const amount=x=>typeof x==="number"&&Number.isFinite(x)&&x>=0;
const day=x=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
function https(x){try{const u=new URL(x);return u.protocol==="https:"&&!u.username&&!u.password&&!u.hash}catch{return false}}
export function planPilot(x){
 if(!x||!text(x.business)||!https(x.website)||!day(x.asOf)||!text(x.audience)||!text(x.objective)||!Array.isArray(x.observations)||!x.observations.length||x.observations.length>30)throw Error("explicit scoped business and observations required");
 const seen=new Set();
 const evidence=x.observations.map(o=>{
  if(!o||!text(o.id)||seen.has(o.id)||!https(o.url)||!day(o.checked)||o.checked>x.asOf||!text(o.description)||!["source-observed","agent-reported","unknown"].includes(o.kind)||!["product","creative","positioning","distribution","customer"].includes(o.category))throw Error("invalid or duplicate observation");
  seen.add(o.id);
  return {id:o.id,url:o.url,checked:o.checked,description:o.description,kind:o.kind,category:o.category};
 });
 if(!Array.isArray(x.hypotheses)||!x.hypotheses.length||x.hypotheses.length>10)throw Error("explicit hypothesis required");
 const observed=new Set(evidence.filter(o=>o.kind==="source-observed").map(o=>o.id));
 const hypotheses=x.hypotheses.map(h=>{
  if(!h||!text(h.statement)||!text(h.test)||!Array.isArray(h.evidenceIds)||!h.evidenceIds.length||!h.evidenceIds.every(id=>observed.has(id)))throw Error("hypotheses require observed evidence references");
  return {statement:h.statement,test:h.test,evidenceIds:h.evidenceIds,status:"unverified"};
 });
 const offer=x.offer;
 if(!offer||!["CAD","USD"].includes(offer.currency)||!amount(offer.price)||!amount(offer.variableCost)||!amount(offer.hours)||!amount(offer.hourlyCost)||!Number.isInteger(offer.deliverables)||offer.deliverables<1||offer.deliverables>10||!text(offer.scope))throw Error("explicit offer economics and scope required");
 const contribution=offer.price-offer.variableCost-offer.hours*offer.hourlyCost;
 const m=x.measurement;
 if(!m||!text(m.primaryMetric)||!text(m.denominator)||!Number.isInteger(m.minSample)||m.minSample<1||!Number.isInteger(m.days)||m.days<1||m.days>30||!text(m.stopRule))throw Error("frozen pilot measurement required");
 return {status:"private-review-only",business:x.business,website:x.website,asOf:x.asOf,audience:x.audience,objective:x.objective,evidence,hypotheses,offer:{...offer,contribution,margin:offer.price?contribution/offer.price:null,classification:"scenario, not revenue"},measurement:m,requiredApprovals:["owner accepts pilot scope","rights and verified product claims reviewed","customer consents to pilot and measurement","approval of each external message/publication and spending"],unsupportedClaims:["estimated competitor ad spend","profitability","market share","guaranteed results","customer willingness to pay"],outreachAllowed:false,publishAllowed:false,paidWorkAuthorized:false};
}
