import test from 'node:test';
import assert from 'node:assert/strict';
import {auditEnvelope,pcmEnvelope} from '../production/creative/audio-cue-audit.mjs';
function fixture(){const bytes=new Uint8Array(96000);for(let i=12000;i<24000;i++){const v=i%2?8000:-8000;bytes[2*i]=v&255;bytes[2*i+1]=(v>>8)&255}return {bytes,plan:{durationSeconds:1,audibleDbfs:-40,maxPeakDbfs:-1,cues:[{id:"pre",start:0,end:.2,expect:"silent"},{id:"contact",start:.25,end:.45,expect:"audible"},{id:"tail",start:.6,end:.9,expect:"silent"}]}}}
test("silence and contact energy",()=>{const x=fixture(),r=auditEnvelope(x.plan,pcmEnvelope(x.bytes));assert.equal(r.status,"energy-check-passed");assert.equal(r.creativeAccepted,false);assert.equal(r.autoPublish,false)});
test("missing contact fails",()=>{const x=fixture();x.plan.cues[1].start=.6;x.plan.cues[1].end=.8;assert.equal(auditEnvelope(x.plan,pcmEnvelope(x.bytes)).status,"needs-review")});
test("unexpected energy fails",()=>{const x=fixture();x.plan.cues[0].start=.3;x.plan.cues[0].end=.45;assert.equal(auditEnvelope(x.plan,pcmEnvelope(x.bytes)).status,"needs-review")});
test("peak above cap fails",()=>{const x=fixture(),e=pcmEnvelope(x.bytes);e[0].peakDbfs=0;assert.equal(auditEnvelope(x.plan,e).status,"needs-review")});
test("missing plan and invalid windows",()=>{const x=fixture(),e=pcmEnvelope(x.bytes);x.plan.cues=[];assert.equal(auditEnvelope(x.plan,e).status,"needs-review");e[2].start=.4;assert.throws(()=>auditEnvelope(x.plan,e));assert.throws(()=>pcmEnvelope(new Uint8Array(3)))});
