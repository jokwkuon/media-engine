import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { novelty, chooseConcept } from "../production/creative/scene/novelty.mjs";
import { sequenceCategories, sequenceGate, compareSequence, sequenceSamples, validateSequence } from "../production/creative/scene/sequence-review.mjs";
import { auditFormLabPlan } from "../production/creative/scene/formlab-readiness.mjs";

const history = [{ id: "last-plate", title: "The last plate",
  premise: "Everyone reached for the big plates. The smallest one never left the rack.",
  visualStory: "Lifters choose large plates. A neglected small plate supplies exactly the weight she needs." }];
const distinct = { title: "Asymmetric Equilibrium", premise: "Two levers and an amber counterweight test mechanical balance.",
  visualStory: "The moving lever swings until the counterweight detaches; the steady lever rises while the other collapses." };
assert.equal(novelty(distinct, history).status, "distinct-candidate");
const duplicate = { ...history[0], title: "A new title" };
assert.equal(novelty(duplicate, history).status, "blocked");
assert.equal(novelty({ ...distinct, title: "The Last Plate!" }, history).status, "blocked");
assert.equal(novelty({ ...history[0], title: "Another plate", premise: history[0].premise + " She notices the rack.", visualStory: history[0].visualStory + " Then the athlete smiles." }, history).status, "review-required");
const candidates = [duplicate, distinct];
const reviews = [
  { index: 0, relevant: true, overlap: "distinct", priorId: null, reason: "New title" },
  { index: 1, relevant: true, overlap: "duplicate", priorId: "last-plate", reason: "Shared themes of weight and balance" }
];
const selection = chooseConcept(candidates, reviews, history);
assert.equal(selection.choice, 1);
assert.equal(selection.decisions[1].advisory, "unsupported-overlap");
assert.equal(chooseConcept([duplicate], [reviews[0]], history).choice, null);
assert.throws(() => chooseConcept(candidates, [reviews[0], reviews[0]], history), /indexes/);

const scene = { shots: [{ id: "first", frames: 105 }, { id: "second", frames: 135 }, { id: "third", frames: 150 }] };
const samples = sequenceSamples(scene);
assert.equal(samples[0].frame, 0);
assert.equal(samples.at(-1).frame, 389);
assert.equal(samples.at(-1).shotId, "third");
assert(samples.every((item, i) => !i || item.frame > samples[i - 1].frame));
const pass = Object.fromEntries(sequenceCategories.map(category => [category, {
  status: "pass", severity: "major", expected: "Clear", observed: "Clear", shotIds: ["first"]
}]));
const clean = { findings: validateSequence(pass, scene) };
const failure = { findings: { ...pass, hook: { ...pass.hook, status: "fail" } } };
const uncertain = { findings: { ...pass, hook: { ...pass.hook, status: "uncertain" } } };
assert(sequenceGate(clean));
assert(!sequenceGate(failure));
assert(!sequenceGate(uncertain));
assert(!sequenceGate({ ...clean, inferenceError: "timeout" }));
assert.deepEqual(compareSequence(failure, clean), { noRegression: true, improved: true });
assert.deepEqual(compareSequence(clean, failure), { noRegression: false, improved: false });
assert.throws(() => validateSequence({ ...pass, hook: { ...pass.hook, shotIds: ["nonexistent"] } }, scene), /nonexistent/);

const draft = JSON.parse(await readFile(new URL("../production/creative/evidence/v22/formlab-editorial-draft.json", import.meta.url), "utf8"));
const audit = auditFormLabPlan(draft, { assets: {} });
assert(audit.findings.some(item => item.id === "formlab-approved-barbell"));
assert(audit.findings.some(item => item.code === "two-independent-moving-bars-required"));
assert(audit.findings.some(item => item.code === "two-hand-contact-missing"));
assert(audit.findings.some(item => item.code === "authored-motion-markers-required"));
console.log("Creative readiness regression tests passed");
