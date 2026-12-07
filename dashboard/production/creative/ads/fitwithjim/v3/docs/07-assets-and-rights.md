# 07 · Assets and rights manifest

| Asset | Source and version | Rights / status | Use allowed now |
|---|---|---|---|
| Siri recording `siri_bench_220.mp4` | Capture bundle `fitwithjim_capture_2026_12_07`, asset `f10_f11_siri_logging_demo_lb_nerd_siri_bench_220_video`, sha256 `f3f4b0ea…3576`; synthetic demo account `demo_lb_nerd` | Owner's own app recording; bundle approval **review_required**, privacy *reviewed* | Internal review only. Public use needs the owner's approval of this asset version **and** of the exact artifact. |
| Orange microphone privacy dot (src 1158, 97) | Inside the recording | Status-bar indicator | Every crop keeps it out of frame (all crops start below y 160) |
| J mark | Owner's `FitWithJim_TikTok_Logo.png`, sha256 `1950a7c9…219b`, crop 440×550+428+352, alpha by alphamerge | Owner's official mark | Brand use, as supplied |
| Wordmark FITWITHJIM | Set in Inter, following the official wordmark's structure | Production approximation | Replace with the official vector when one exists |
| Inter 4.1 (Display Black, BlackItalic, Bold, SemiBold, Light; Text Regular, Medium, SemiBold) | rsms/inter release zip, sha256 `9883fdd4…b11e`, 8 TTF hashes in `inputs.lock.json` | SIL Open Font License 1.1 (`Inter-OFL.txt` kept with the fonts) | Free for commercial video |
| Score and SFX | `audio/score.py`, synthesized in code | Original work, no samples | Unrestricted |
| GSAP 3.14.2 | Vendored by HyperFrames | GSAP standard licence (free, including commercial, since 2025) | Rendering only |
| Reference films R01–R13 | Official YouTube channels | Third-party copyright | Study only; frames kept in a git-ignored folder; nothing reused |

**Not used, on purpose:**
- `siri_fail_then_success.mp4`, which shows Siri saying "I can't log a set in fitwithjim.".
- Any ChatGPT (f21, pending) or Watch (f29, pending) material.
- The banner imagery, whose provenance is unknown.
- The lime "jim" mark.

**Personal data:** none. The account is a synthetic demo; status bar, notifications and account identifiers are cropped out.
**Authorization in code:** `render.mjs` refuses assets that are missing from the bundle, whose sha256 differs, that are rejected, restricted or revoked, or that are private. It was tested with all four negative cases. It has no publish path.
