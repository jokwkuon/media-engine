import { z } from "zod";
import { jobs } from "../../catalog.mjs";

const studyFields = ["population", "conditions", "measurements", "limitation", "finding"];
const studies = new Map(jobs.flatMap(job => job.evidence ? [[job.evidence.url, job.evidence]] : []));

const id = z.string().regex(/^[a-z][a-z0-9-]{0,63}$/);
const label = z.string().trim().min(1).max(160);
const name = z.string().min(1).max(100);
const frame = z.number().int().min(0).max(1800);
const coordinates = z.tuple([z.number(), z.number(), z.number()]);
const keys = z.array(z.strictObject({ frame, position: coordinates, target: coordinates })).min(1).max(30);
const actor = z.strictObject({
  id, asset: id, position: coordinates, yaw: z.number().min(-360).max(360),
  action: id, actionStart: frame, rate: z.number().min(0.25).max(4),
  expressions: z.array(z.strictObject({ frame, control: name, value: z.number().min(0).max(1) })).max(60),
  lookAt: coordinates.optional()
});
const prop = z.strictObject({
  id, asset: id, position: coordinates, yaw: z.number().min(-360).max(360),
  motion: z.array(z.strictObject({ frame, position: coordinates, rotationDegrees: z.tuple([z.number().min(-360).max(360), z.number().min(-360).max(360), z.number().min(-360).max(360)]) })).min(2).max(120).optional(),
  attachment: z.strictObject({ actor: id, bone: name, offset: coordinates }).optional(),
  contacts: z.array(z.strictObject({
    actor: id, control: id, offset: coordinates, start: frame, end: frame,
    tolerance: z.number().min(0.001).max(0.1)
  })).max(8).optional()
});
const overlay = z.strictObject({
  start: frame, end: frame, text: label, anchor: z.enum(["top", "bottom"]), phase: id.optional(),
  study: z.strictObject({ source: z.url(), field: z.enum(studyFields) }).optional()
});
const base = {
  id, frames: frame.min(12), intent: label,
  phases: z.array(z.strictObject({ id, frame })).max(30),
  overlays: z.array(overlay).max(12),
  ambience: id.optional(),
  audioPolicy: z.enum(["preserve-source", "preserve-source-and-mix-cues",
    "replace-source", "mix-declared-audio", "intentional-silence"]).optional(),
  sound: z.array(z.strictObject({ frame, asset: id, phase: id.optional() })).max(20),
  transition: z.enum(["cut", "fade-out"])
};
const blender = z.strictObject({
  ...base, renderer: z.literal("blender"), environment: id, lighting: id,
  materialPreset: z.enum(["as-authored", "clay-review"]),
  actors: z.array(actor).max(8), props: z.array(prop).max(24),
  camera: z.strictObject({ lens: z.number().min(14).max(135), keys })
});
const clip = renderer => z.strictObject({
  ...base, renderer: z.literal(renderer), asset: id, inFrame: frame
});
export const shotSchema = z.discriminatedUnion("renderer", [
  blender, clip("hyperframes"), clip("comfyui"), clip("licensed-footage")
]);
export const manifestSchema = z.strictObject({
  version: z.literal("2.2"), title: label, premise: label, editorialIntent: label,
  width: z.literal(1080), height: z.literal(1920), fps: z.literal(30),
  evidence: z.array(z.url()).max(12), shots: z.array(shotSchema).min(1).max(24)
});

const provenance = {
  description: label,
  location: z.string().min(1).max(300), sha256: z.string().regex(/^[a-f0-9]{64}$/),
  origin: z.url(), author: label, license: label, licenseUrl: z.url(), attribution: z.string().max(500),
  version: label, permittedUses: z.array(z.enum(["test", "production", "distribution"])).min(1),
  redistribution: label
};
const asset = (kind, fields) => z.strictObject({ ...provenance, kind: z.literal(kind), ...fields });
export const registrySchema = z.strictObject({
  version: z.literal(1),
  assets: z.record(id, z.discriminatedUnion("kind", [
    asset("character", { collection: name, armature: name, rig: id,
      gazeBone: name.optional(),
      contactControls: z.record(id, z.strictObject({ ikBone: name, effectorBone: name })).optional()
    }),
    asset("action", { action: name, rig: id, verifiedPhases: z.record(id, z.number().min(0).max(1800)) }),
    ...["environment", "lighting", "prop"].map(kind => asset(kind, { collection: name })),
    asset("hyperframes", { format: z.enum(["mp4", "html"]).optional(), availableFrames: frame.optional() }),
    ...["comfyui", "licensed-footage"].map(kind => asset(kind, { availableFrames: frame.optional() })),
    asset("sound", {})
  ]))
});

export function validateScene(input, registry, use = "production", approvedEvidence = new Set()) {
  const scene = manifestSchema.parse(input);
  const { assets } = registrySchema.parse(registry);
  const unique = (items, label) => {
    if (new Set(items).size !== items.length) throw new Error("Duplicate " + label);
  };
  const resolve = (assetId, kind) => {
    const entry = Object.hasOwn(assets, assetId) && assets[assetId];
    if (!entry || entry.kind !== kind || !entry.permittedUses.includes(use)) {
      throw new Error(`Asset ${assetId} is unavailable for ${kind}/${use}`);
    }
    return entry;
  };
  unique(scene.shots.map(shot => shot.id), "shot ID");
  if (scene.shots.reduce((total, shot) => total + shot.frames, 0) > 1800) throw new Error("Timeline exceeds 60 seconds");
  for (const url of scene.evidence) if (!approvedEvidence.has(url)) throw new Error("Unapproved evidence " + url);
  for (const shot of scene.shots) {
    unique(shot.phases.map(phase => phase.id), "phase ID");
    const phases = new Map(shot.phases.map(phase => [phase.id, phase.frame]));
    const within = value => {
      if (value >= shot.frames) throw new Error("Event outside shot " + shot.id);
    };
    for (const phase of shot.phases) within(phase.frame);
    for (const event of [...shot.overlays, ...shot.sound]) {
      const start = event.start ?? event.frame;
      within(start);
      if (event.end !== undefined && (event.end <= start || event.end > shot.frames)) throw new Error("Invalid overlay range");
      if (event.phase !== undefined && phases.get(event.phase) !== start) throw new Error("Cue does not start on its phase");
    }
    for (const overlay of shot.overlays) {
      if (overlay.study && (!scene.evidence.includes(overlay.study.source) ||
          studies.get(overlay.study.source)?.[overlay.study.field] !== overlay.text)) {
        throw new Error("Study annotation does not match approved wording");
      }
    }
    const cues = Boolean(shot.ambience || shot.sound.length);
    const policy = shot.audioPolicy;
    const usesSource = policy === "preserve-source" || policy === "preserve-source-and-mix-cues";
    if ((usesSource && shot.renderer === "blender") ||
        (["preserve-source", "intentional-silence"].includes(policy) && cues) ||
        (["replace-source", "mix-declared-audio", "preserve-source-and-mix-cues"].includes(policy) && !cues)) {
      throw new Error("Audio policy conflicts with shot sources or cues");
    }
    if (shot.ambience) resolve(shot.ambience, "sound");
    for (const event of shot.sound) resolve(event.asset, "sound");
    if (shot.renderer !== "blender") {
      const media = resolve(shot.asset, shot.renderer);
      if (media.availableFrames !== undefined && shot.inFrame + shot.frames > media.availableFrames) {
        throw new Error("Clip range exceeds registry duration");
      }
      if (phases.size) throw new Error("Verified motion phases require a Blender action");
      continue;
    }
    resolve(shot.environment, "environment");
    resolve(shot.lighting, "lighting");
    unique([...shot.actors, ...shot.props].map(item => item.id), "scene object ID");
    if (shot.camera.keys[0].frame !== 0) throw new Error("Camera requires an initial key");
    shot.camera.keys.forEach((key, index) => {
      within(key.frame);
      if (index && key.frame <= shot.camera.keys[index - 1].frame) throw new Error("Camera keys must increase");
      if (key.position.every((axis, i) => axis === key.target[i])) throw new Error("Camera position equals target");
    });
    const verified = new Map();
    for (const character of shot.actors) {
      within(character.actionStart);
      const rig = resolve(character.asset, "character");
      const action = resolve(character.action, "action");
      if (rig.rig !== action.rig) throw new Error("Action and character rigs are incompatible");
      for (const expression of character.expressions) within(expression.frame);
      if (character.lookAt && !rig.gazeBone) throw new Error("Rig has no configured gaze control");
      if (character.lookAt?.every((axis, i) => axis === character.position[i])) throw new Error("Look target equals actor root");
      for (const [phase, offset] of Object.entries(action.verifiedPhases)) {
        const eventFrame = character.actionStart + Math.round(offset / character.rate);
        if (!verified.has(phase)) verified.set(phase, new Set());
        verified.get(phase).add(eventFrame);
      }
    }
    for (const phase of shot.phases) {
      if (!verified.get(phase.id)?.has(phase.frame)) throw new Error("Motion phase has no matching authored action marker");
    }
    const occupied = new Map();
    const actors = new Map(shot.actors.map(character => [character.id, character]));
    for (const prop of shot.props) {
      resolve(prop.asset, "prop");
      if (prop.motion) {
        if (prop.attachment) throw new Error("Independent equipment motion cannot be bone-attached");
        if (prop.motion[0].frame !== 0) throw new Error("Equipment motion requires an initial key");
        prop.motion.forEach((key, index) => {
          within(key.frame);
          if (index && key.frame <= prop.motion[index - 1].frame) throw new Error("Equipment motion keys must increase");
        });
      }
      if (prop.attachment && !actors.has(prop.attachment.actor)) {
        throw new Error("Attachment actor is missing");
      }
      for (const contact of prop.contacts || []) {
        if (prop.attachment) throw new Error("IK contacts require independently positioned equipment, not a bone-attached prop");
        const actor = actors.get(contact.actor);
        const controls = actor && assets[actor.asset].contactControls;
        if (!controls || !Object.hasOwn(controls, contact.control)) throw new Error("Unknown rig contact control");
        within(contact.start);
        if (contact.end <= contact.start || contact.end > shot.frames) throw new Error("Invalid contact interval");
        const key = contact.actor + "/" + controls[contact.control].ikBone;
        const ranges = occupied.get(key) || [];
        if (ranges.some(range => contact.start < range.end && contact.end > range.start)) {
          throw new Error("Overlapping contacts for one rig control");
        }
        occupied.set(key, [...ranges, contact]);
      }
    }
  }
  return scene;
}
