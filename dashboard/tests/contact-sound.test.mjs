import test from "node:test";import assert from "node:assert/strict";
import {contactPlan,contactWav} from "../production/creative/contact-sound.mjs";
import {auditEnvelope,pcmEnvelope} from "../production/creative/audio-cue-audit.mjs";
const config={duration:4,beats:{hits:[1,3]},events:[{beat:"hits",index:0,kind:"tap",gain:.6},{beat:"hits",index:1,kind:"commit",gain:.5}]};
test("deterministic authored nonmusical contact waveform preserves silence",()=>{const p=contactPlan(config),w=contactWav(p);assert.deepEqual(w,contactWav(p));assert.equal(w.toString("ascii",0,4),"RIFF");const r=auditEnvelope(p.audit,pcmEnvelope(w.subarray(44)));assert.equal(r.status,"energy-check-passed",JSON.stringify(r));assert.equal(r.creativeAccepted,false);assert.ok(r.cues.some(c=>c.expect==="silent"))});
test("unknown action, arbitrary time, duplicate or overlap blocked",()=>{for(const events of [[{beat:"made_up",kind:"tap",gain:.6}],[{beat:"hits",index:0,kind:"music",gain:.6}],[config.events[0],config.events[0]]])assert.throws(()=>contactPlan({...config,events}));assert.throws(()=>contactPlan({...config,beats:{hits:[1,1.1]}}));assert.throws(()=>contactPlan({...config,duration:1}))});
