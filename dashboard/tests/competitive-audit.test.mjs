import test from "node:test";
import assert from "node:assert/strict";
import {auditCoverage} from "../production/competitive-audit.mjs";
const r={platform:"instagram",observations:16,competitors:2,with_views:9,with_likes:16,with_saves:0,oldest_observed:"2026-11-27",newest_observed:"2026-11-27"};
test("coverage distinguishes missing platform, missing metrics and stale observations",()=>{
 const a=auditCoverage([r],{asOf:"2026-12-09",requiredPlatforms:["instagram","youtube"],maxAgeDays:7});
 assert.equal(a.platforms[0].status,"stale");assert.equal(a.platforms[0].coverage.views,9/16);assert.equal(a.platforms[1].status,"unknown");assert.equal(a.complete,false);assert.ok(a.unsupportedConclusions.includes("advertising spend"));
});
test("invalid and duplicate aggregate rows fail closed",()=>{const opts={asOf:"2026-12-09",requiredPlatforms:["instagram"]};assert.throws(()=>auditCoverage([r,r],opts));assert.throws(()=>auditCoverage([{...r,with_views:17}],opts))});
