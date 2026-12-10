#!/usr/bin/env bash
# Learning test L · Lock Screen: link pinned inputs into this concept's assets/ (git-ignored).
# Same steps and checks as ../../prepare.mjs, scoped to this one concept so the other concepts' assets are untouched.
# Difference: this recording is FULL range (yuvj420p, color_range=pc), the Siri clip prepare.mjs handles is tv range,
# so the conversion uses in_range=pc. inputs.lock.json is NOT modified: prepare.mjs hard-codes the Siri entry and
# would not read a second footage entry, so adding one would change nothing.
#
#   FWJ_LOGO=/mnt/c/Users/USER/Downloads/FitWithJim_TikTok_Logo.png bash prepare.sh      (from dashboard/)
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
v3="$(cd "$here/../.." && pwd)"
dash="$(cd "$v3/../../../../.." && pwd)"
bundle="${FWJ_BUNDLE:-$HOME/fwj-inbox/fitwithjim_capture_2026_12_07}"
shared="$dash/production-output/creative-overhaul-2026-12-07/_work"          # prepare.mjs outputs (fonts)
work="$dash/production-output/creative-overhaul-2026-12-07/08-learning-test/_work"
: "${FWJ_LOGO:?set FWJ_LOGO to the official J mark PNG}"
ASSET_ID=f12_f13_lock_screen_leg_day_skipper_lock_screen_logging_video
REL=assets/f12_f13_lock_screen/leg_day_skipper/lock_screen_logging.mp4
SHA=862a25cd1d97bf47a9e22c146daff53e1b4dc4f55e687b1cd038f8cf8dbcabe0

pin() { local got; got=$(sha256sum "$1" | cut -d' ' -f1); [ "$got" = "$2" ] || { echo "sha256 mismatch: $1" >&2; exit 1; }; }

# 1. authorization: same rule as render.mjs (in manifest, same sha256, not rejected/restricted/revoked/private)
python3 -I - "$bundle/manifest.json" "$ASSET_ID" "$SHA" <<'PY'
import json, sys
m = json.load(open(sys.argv[1])); a = next((x for x in m["assets"] if x["id"] == sys.argv[2]), None)
assert a, "asset not in bundle manifest"
assert a["sha256"] == sys.argv[3], "sha256 differs from manifest"
assert a["approval"] not in ("rejected", "restricted", "revoked") and a["privacy"] != "private", a
f = next(x for x in m["features"] if x["id"] == a["feature_id"])
print(f"authorized for internal review: {a['id']} approval={a['approval']} privacy={a['privacy']} feature={f['id']} status={f['status']}")
PY
pin "$bundle/$REL" "$SHA"
pin "$FWJ_LOGO" "$(python3 -I -c 'import json,sys;print(json.load(open(sys.argv[1]))["brand"]["j_mark_png"]["sha256"])' "$v3/inputs.lock.json")"

# 2. footage: all-intra, full -> tv range, BT.601 -> BT.709 matrix (scale cannot take "bt470bg"; it is bt601)
mkdir -p "$work/footage" "$work/brand"
foot="$work/footage/lock_screen_logging.allintra.mp4"
[ -e "$foot" ] || ffmpeg -v error -y -i "$bundle/$REL" -an \
  -vf "scale=in_color_matrix=bt601:out_color_matrix=bt709:in_range=pc:out_range=tv,format=yuv420p" \
  -c:v libx264 -preset slow -crf 12 -g 1 -color_primaries bt709 -color_trc bt709 -colorspace bt709 -color_range tv "$foot"

# 3. brand: the official J, cropped and turned white-on-alpha with the exact filter prepare.mjs uses
crop=$(python3 -I -c 'import json,sys;print(json.load(open(sys.argv[1]))["brand"]["j_mark_png"]["crop"])' "$v3/inputs.lock.json")
jm="$work/brand/j-mark-alpha.png"
[ -e "$jm" ] || ffmpeg -v error -y -i "$FWJ_LOGO" -filter_complex \
  "[0]crop=$crop,format=gray,split[m][w];[w]lutyuv=y=255[white];[white][m]alphamerge,format=ya8" "$jm"

# 4. link into assets/ (fonts pinned against the lock; GSAP from HyperFrames' vendor folder)
a="$here/assets"; rm -rf "$a"; mkdir -p "$a"/{footage,brand,fonts,vendor}
ln -s "$foot" "$a/footage/lock.mp4"
cp "$jm" "$a/brand/j-mark.png"
python3 -I - "$v3/inputs.lock.json" "${FWJ_FONTS:-$shared/fonts}" "$a/fonts" <<'PY'
import json, sys, hashlib, shutil, os
lock, src, dst = sys.argv[1:4]
for f, want in json.load(open(lock))["fonts"]["files"].items():
    p = os.path.join(src, f); got = hashlib.sha256(open(p, "rb").read()).hexdigest()
    assert got == want, f"font {f}: sha256 mismatch"; shutil.copy(p, os.path.join(dst, f))
PY
for g in "$dash/production/hyperframes/node_modules/hyperframes/dist/vendor/npm/gsap@3.14.2/dist/gsap.min.js" \
         "$HOME/projects/media-engine/dashboard/production/hyperframes/node_modules/hyperframes/dist/vendor/npm/gsap@3.14.2/dist/gsap.min.js"; do
  [ -e "$g" ] && { cp "$g" "$a/vendor/gsap.min.js"; break; }
done
[ -e "$a/vendor/gsap.min.js" ] || { echo "HyperFrames GSAP not found" >&2; exit 1; }
echo "prepared concepts/l-lock-screen/assets"
