"use client";

import { brandContextSchema, resolveBrandContext } from "../lib/brand-context";

const lists = [
  ["productFacts", "Approved product facts"],
  ["campaignGoals", "Campaign goals"],
  ["contentPillars", "Content pillars"],
  ["prohibitedClaims", "Prohibited claims"],
  ["creativeDecisions", "Approved creative decisions"],
  ["unverifiedPositioning", "Positioning (not yet verified; never used as a claim)"],
] as const;

export function BrandContextEditor({name,audience,identity,busy,onSave}:{
  name:string;
  audience:string;
  identity:Record<string,unknown>;
  busy:boolean;
  onSave:(update:{audience:string;identity:Record<string,unknown>})=>Promise<void>;
}) {
  const context=resolveBrandContext(name,identity);
  return <details>
    <summary>Edit planning context</summary>
    <form onSubmit={event=>{
      event.preventDefault();
      const form=event.currentTarget,data=new FormData(form);
      const lines=Object.fromEntries(lists.map(([key])=>[key,String(data.get(key)).split("\n").map(line=>line.trim()).filter(Boolean)]));
      const parsed=brandContextSchema.safeParse({...lines,tone:data.get("tone"),visualIdentity:data.get("visualIdentity")});
      if(!parsed.success){
        const target=form.elements.namedItem(String(parsed.error.issues[0]?.path[0]));
        if(target instanceof HTMLTextAreaElement){
          target.setCustomValidity("Use up to eight lines of 160 characters each.");
          target.reportValidity();
        }
        return;
      }
      void onSave({audience:String(data.get("audience")).trim(),identity:{...identity,...parsed.data}});
    }}>
      <label>Audience<input name="audience" maxLength={240} defaultValue={audience}/></label>
      <label>Tone<input name="tone" maxLength={240} defaultValue={context.tone}/></label>
      <label>Visual identity<textarea name="visualIdentity" maxLength={400} defaultValue={context.visualIdentity}/></label>
      {lists.map(([key,label])=><label key={key}>{label}<textarea name={key} rows={3} defaultValue={context[key].join("\n")} onChange={event=>event.currentTarget.setCustomValidity("")}/></label>)}
      <button className="primary" disabled={busy}>Save planning context</button>
    </form>
  </details>;
}
