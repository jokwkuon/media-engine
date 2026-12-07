# Formats

## 9:16 short ad (TikTok, Reels, Shorts): 1080×1920, 30 fps, 10–15 s

- Muted-first: the story must work with sound off; sound adds weight, never carries meaning alone.
- Safe area: 288–1248 px down; 120–960 across above y 840, 120–780 below (TikTok rail). `hyperframes check` enforces it.
- Structure that worked (FitWithJim v3 B): hook with real product at frame 0 (0–2.3 s) → one contrast beat (≈1 s) → proof crop (≈1.5 s) → pull back to context (≈2.5 s) → end card (3 s).
- Master: H.264 High yuv420p bt709, AAC 48 kHz; −14 LUFS integrated, true peak ≤ −1.5 dBTP measured on the encoded file.

## Product demo with real screen recordings

- Pin the recording by sha256; re-encode all-intra for frame-accurate seeking; convert the colour matrix explicitly (many phone recordings are tagged bt470bg/bt601).
- Never paint over UI. Ad type sits beside the UI or on its own beat. Label demo data once, small, consistently.
- Crop with a window (clip-path) + camera (transform) in source pixel space; a crop must never cut a word or expose status-bar indicators.

## Not yet covered

Carousels, App Store previews, landscape. Add a section when one is produced and reviewed; do not guess rules ahead of evidence.
