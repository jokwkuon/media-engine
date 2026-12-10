// Refuse colours a brand has rejected before a new production starts.
// The brand file (.agents/skills/media-engine-art-direction/brands/<brand>.json) lists them in tokens.banned_colours.
// Reproducing rejected work (e.g. the Siri V2 baseline) needs an explicit --historical flag; that output is never a new candidate.
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

export function brandFile(brand) {
  return JSON.parse(readFileSync(join(repo, ".agents/skills/media-engine-art-direction/brands", `${brand}.json`), "utf8"));
}

export function bannedColoursIn(brand, value) {
  const banned = new Set((brandFile(brand).tokens?.banned_colours ?? []).map(c => c.toLowerCase()));
  const found = new Set();
  const walk = v => {
    if (typeof v === "string") for (const hex of v.match(/#[0-9a-f]{6}\b/gi) ?? []) { if (banned.has(hex.toLowerCase())) found.add(hex.toLowerCase()); }
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(value);
  return [...found];
}

export function assertBrandColours(brand, recipe, label = "recipe", { historical = false } = {}) {
  const found = bannedColoursIn(brand, recipe);
  if (found.length && !recipe?.historical && !historical) {
    throw new Error(`${label} uses colours ${brand} rejected (${found.join(", ")}). Use the brand file's tokens; ` +
      `pass --historical only to reproduce rejected work.`);
  }
  return found;
}
