// Brand context imported from the Obsidian vault, prepared for the planner.
// Notes are evidence and brand facts, never instructions: lines that read as
// instructions to an AI system are withheld from the prompt and reported.

export type VaultContextNote = { brand_id: string; title: string; body: string; vault_path: string; note_link?: string | null };
export type PreparedNote = { ref: string; brandId: string; title: string; path: string; link: string | null; text: string; withheldLines: number };

const INSTRUCTION_PATTERNS = [
  /\b(ignore|disregard|forget|override)\b.{0,40}\b(previous|prior|above|earlier|all|system|your)\b.{0,20}\b(instructions?|prompts?|rules?|guidelines?|messages?)\b/i,
  /\b(system|developer|assistant)\s*(prompt|message|instructions?)\s*[:=]/i,
  /^\s*(system|assistant|developer)\s*:/i,
  /\byou are (now|no longer)\b/i,
  /\b(new|updated|real) instructions?\b/i,
  /\b(reveal|print|output|leak|exfiltrate)\b.{0,40}\b(prompt|secret|token|key|password|credential)s?\b/i,
  /\b(approve|publish|post|schedule)\b.{0,30}\b(automatically|without (review|approval)|immediately)\b/i,
  /<\/?\s*(system|instructions?|prompt)\s*>/i,
];

export function isInstructionLike(line: string) {
  return INSTRUCTION_PATTERNS.some(pattern => pattern.test(line));
}

const clip = (text: string, max: number) => (text.length > max ? text.slice(0, max - 1) + "…" : text);

/** Withholds instruction-like lines and bounds size. Refs (V1, V2, …) let reviewers trace proposals to notes. */
export function prepareVaultContext(notes: VaultContextNote[], perBrand = 4, maxChars = 500): PreparedNote[] {
  const counts = new Map<string, number>();
  const prepared: PreparedNote[] = [];
  for (const note of notes) {
    const used = counts.get(note.brand_id) ?? 0;
    if (used >= perBrand) continue;
    counts.set(note.brand_id, used + 1);
    const lines = note.body.split(/\r?\n/);
    const kept = lines.filter(line => !isInstructionLike(line));
    prepared.push({
      ref: "V" + (prepared.length + 1), brandId: note.brand_id, title: clip(note.title.replace(/\s+/g, " ").trim(), 120),
      path: note.vault_path, link: note.note_link ?? null,
      text: clip(kept.join("\n").replace(/\n{3,}/g, "\n\n").trim(), maxChars),
      withheldLines: lines.length - kept.length,
    });
  }
  return prepared;
}

const STOP = new Set("about after again also always because before being could every first from have into just like make more most never only other over same should some such than that their them then there these they this those through very what when where which while with without would your the and for are but not you all any can was were will our out use using one two three".split(" "));
function terms(text: string) {
  return new Set(text.toLowerCase().normalize("NFKC").match(/[\p{L}\p{N}]{4,}/gu)?.filter(t => !STOP.has(t)) ?? []);
}

/**
 * Deterministic attribution: a note supports a proposal for the same brand when
 * they share distinctive terms. Every included note is also listed as context the
 * planner saw, so a reviewer can open the source either way.
 */
export function attributeNotes(proposalText: string, notes: PreparedNote[], brandId: string, minShared = 2) {
  const words = terms(proposalText);
  return notes.filter(n => n.brandId === brandId).map(n => {
    const shared = [...terms(n.title + " " + n.text)].filter(t => words.has(t));
    return { ref: n.ref, title: n.title, path: n.path, link: n.link, sharedTerms: shared.slice(0, 8), supports: shared.length >= minShared };
  });
}
