// Lexical screening is intentionally conservative: a shared subject is not a duplicate film.
const stop = new Set("a an the and or for to of in on with is are was were be been it its they their he she his her this that these those then from by as at two one same about into while during after before over through each".split(" "));
const normalize = value => String(value ?? "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const tokens = value => new Set(normalize(value).split(" ").filter(word => word.length > 2 && !stop.has(word)));
export function similarity(left, right) {
  const a = tokens(left), b = tokens(right);
  if (!a.size || !b.size) return 0;
  const common = [...a].filter(word => b.has(word)).length;
  return common / (a.size + b.size - common);
}
const substantialExact = (a, b) => normalize(a) === normalize(b) && tokens(a).size >= 5;
export function novelty(candidate, history) {
  const matches = [];
  for (const prior of history) {
    const title = similarity(candidate.title, prior.title);
    const premise = similarity(candidate.premise, prior.premise);
    const progression = similarity(candidate.visualStory, prior.visualStory);
    // Titles alone are not a film fingerprint. Exact title reuse is a separate conflict.
    const titleConflict = Boolean(normalize(candidate.title)) && normalize(candidate.title) === normalize(prior.title);
    const exact = substantialExact(candidate.visualStory, prior.visualStory) ||
      (substantialExact(candidate.premise, prior.premise) && progression >= 0.5);
    const close = (progression >= 0.5 && premise >= 0.25) || (premise >= 0.65 && progression >= 0.25);
    if (exact || titleConflict || close) matches.push({
      priorId: prior.id, title, premise, progression,
      kind: exact ? "duplicate" : titleConflict ? "title-conflict" : "near-match"
    });
  }
  const status = matches.some(match => match.kind === "duplicate" || match.kind === "title-conflict")
    ? "blocked" : matches.length ? "review-required" : "distinct-candidate";
  return { status, matches, basis: "lexical screening, not proof of semantic originality" };
}
export function chooseConcept(concepts, reviews, history) {
  if (reviews.length !== concepts.length || new Set(reviews.map(review => review.index)).size !== concepts.length ||
      reviews.some(review => !Number.isInteger(review.index) || review.index < 0 || review.index >= concepts.length)) {
    throw new Error("Invalid concept review indexes");
  }
  const decisions = reviews.map(review => {
    const screening = novelty(concepts[review.index], history);
    // Unsupported thematic judgments are logged, not promoted to a duplicate veto.
    const supportedMatch = screening.matches.some(match => match.priorId === review.priorId);
    const advisory = ["similar", "duplicate"].includes(review.overlap) && !supportedMatch
      ? "unsupported-overlap" : review.overlap;
    return { index: review.index, relevant: review.relevant, screening, advisory, priorId: review.priorId, reason: review.reason };
  });
  return { decisions, choice: decisions.find(item => item.relevant && item.screening.status === "distinct-candidate")?.index ?? null };
}
