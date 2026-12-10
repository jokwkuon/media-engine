// Decide what an owner-recorded FitWithJim asset may be used for.
//
// Owner footage, screen recordings and voice memos start as test-only. They resolve for
// "production" only when the owner approved them, and for "distribution" only when they are
// production-approved and the run passes --distribution. Every approval source must agree:
// one "review_required" anywhere keeps the asset test-only.
//
// Sources:
//   selection: the asset's entry in selections.json; `approval` is "approved" or "review_required" (missing = review_required).
//   bundle:    a product capture bundle manifest (product-intelligence contract v1). Its assets are matched by sha256.

export const APPROVALS = ["approved", "review_required"];

function checkApproval(value, where) {
  if (value !== undefined && !APPROVALS.includes(value)) {
    throw new Error(`${where}: approval must be one of ${APPROVALS.join(", ")} (got ${JSON.stringify(value)})`);
  }
}

// Map sha256 -> approval from a capture bundle manifest. Conflicting entries for one hash stay review_required.
export function bundleApprovals(bundle) {
  if (!bundle || !Array.isArray(bundle.assets)) throw new Error("Bundle manifest has no assets list");
  const byHash = new Map();
  for (const asset of bundle.assets) {
    if (typeof asset?.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(asset.sha256)) {
      throw new Error(`Bundle asset ${asset?.id ?? "?"} has no valid sha256`);
    }
    checkApproval(asset.approval, `Bundle asset ${asset.id}`);
    const approval = asset.approval ?? "review_required";
    const previous = byHash.get(asset.sha256);
    byHash.set(asset.sha256, previous && previous !== approval ? "review_required" : approval);
  }
  return byHash;
}

// Returns { permittedUses, approval, reasons } for one owner-recorded asset.
/**
 * @param {{ id: string, sha256: string, selection?: { approval?: string } | null,
 *   bundle?: Map<string, string>, distribution?: boolean }} input
 */
export function ownerAssetUses({ id, sha256, selection, bundle, distribution = false }) {
  checkApproval(selection?.approval, `selections.json ${id}`);
  const reasons = [];
  const selected = selection?.approval ?? "review_required";
  if (selected !== "approved") reasons.push(`selections.json marks ${id} ${selected}`);
  if (bundle?.has(sha256) && bundle.get(sha256) !== "approved") {
    reasons.push(`capture bundle marks ${id} ${bundle.get(sha256)}`);
  }
  if (reasons.length) return { permittedUses: ["test"], approval: "review_required", reasons };
  return {
    permittedUses: distribution ? ["test", "production", "distribution"] : ["test", "production"],
    approval: "approved", reasons
  };
}

// Is a validateScene error only about an asset not being cleared for this use?
export function isPermissionError(error, use) {
  return new RegExp(`^Asset \\S+ is unavailable for [a-z-]+/${use}$`).test(String(error?.message ?? ""));
}
