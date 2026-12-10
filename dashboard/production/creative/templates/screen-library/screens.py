"""Screen library: dedupe + tag + clean status bar (9:41, full signal, Wi-Fi, full battery) for real app screenshots.

Sources: the 205 capture screenshots (understanding/notes.jsonl) + any PNG/JPG in ~/media-engine-private/intake/screens-*/.
Output: ~/media-engine-private/screens/{clean/<screen_id>.png, index.json, contact-*.jpg}.
Only the status-bar strips are repainted, and only when their background is uniform; everything else stays pixel-identical.
Run: comfy-venv python screens.py   (needs PIL + numpy)
"""
import glob, hashlib, json, os, re, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont

HOME = os.path.expanduser('~/media-engine-private')
OUT = f'{HOME}/screens'
NOTES = f'{HOME}/v2-work/understanding/notes.jsonl'
FONT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fonts/Inter-SemiBold.ttf')
W, H = 1206, 2622
# status-bar strips at 3x (measured on f26 calendar): time ear and icon ear; island in between is never touched
LEFT, RIGHT = (96, 58, 330, 138), (846, 58, 1190, 138)
# checked by eye: no status-bar glyphs on these (Lock Screen hides them behind the island), so they ship unchanged
VERIFIED_NO_STATUS = {'f12_f13_lock_screen_leg_day_skipper_lock_screen_live_activity'}


def sha(p):
    return hashlib.sha256(open(p, 'rb').read()).hexdigest()


def uniform_bg(a, box):
    """Border colour of the strip if the strip's border is one flat colour, else None."""
    x0, y0, x1, y1 = box
    edge = np.concatenate([a[y0, x0:x1], a[y1 - 1, x0:x1], a[y0:y1, x0], a[y0:y1, x1 - 1]])
    return tuple(int(v) for v in np.median(edge, axis=0)) if edge.std(axis=0).max() < 3 else None


def draw_bar(img, fg):
    d = ImageDraw.Draw(img)
    f = ImageFont.truetype(FONT, 51)
    tb = d.textbbox((0, 0), '9:41', font=f)
    d.text((222 - (tb[2] - tb[0]) / 2 - tb[0], 116 - tb[3]), '9:41', font=f, fill=fg)  # centred in the left ear, baseline 116
    # cellular: 4 bars, bottom-aligned at y=116
    for i, h in enumerate((14, 20, 27, 35)):
        x = 862 + i * 14
        d.rounded_rectangle((x, 116 - h, x + 9, 116), radius=3, fill=fg)
    # Wi-Fi: 3 arcs + dot, apex at (965, 116)
    cx, cy = 965, 120
    for r, w in ((40, 8), (26, 8)):
        d.arc((cx - r, cy - r, cx + r, cy + r), 225, 315, fill=fg, width=w)
    d.pieslice((cx - 13, cy - 13, cx + 13, cy + 13), 225, 315, fill=fg)
    # battery: body outline 40% + full white fill + nub
    dim = tuple(int(c * .4 + b * .6) for c, b in zip(fg, img.getpixel((1050, 60))))
    d.rounded_rectangle((1012, 80, 1086, 116), radius=11, outline=dim, width=3)
    d.rounded_rectangle((1018, 86, 1080, 110), radius=7, fill=fg)
    d.rounded_rectangle((1091, 91, 1096, 105), radius=2, fill=dim)


def clean(path):
    img = Image.open(path).convert('RGB')
    if img.size != (W, H):
        return img, 'unsupported-size'
    a = np.asarray(img).astype(int)
    bgs = [uniform_bg(a, LEFT), uniform_bg(a, RIGHT)]
    if None in bgs or bgs[0] != bgs[1]:
        return img, 'manual'  # wallpaper, banner or sheet behind the status bar: don't guess
    bg = bgs[0]
    fg = (255, 255, 255) if sum(bg) < 384 else (0, 0, 0)
    d = ImageDraw.Draw(img)
    d.rectangle(LEFT, fill=bg)
    d.rectangle(RIGHT, fill=bg)
    draw_bar(img, fg)
    return img, 'cleaned'


def sources():
    seen = {}
    for l in open(NOTES):
        try:
            r = json.loads(l)
        except ValueError:
            continue
        if r.get('kind') != 'screenshot':
            continue
        sid = re.sub(r'_screenshot$', '', r['asset_id'])
        h = sha(r['keyframe'])
        seen.setdefault(h, dict(screen_id=sid, src=r['keyframe'], asset_id=r['asset_id'], asset_sha256=h, feature=r.get('feature_id') or r.get('feature_rule'),
            screen=r.get('identity'), persona=r.get('persona_id'), synthetic_data=bool(r.get('synthetic_data')),
            personal_data_ocr=bool(r.get('personal_data_ocr')), values=r.get('text', [])))
    for p in sorted(glob.glob(f'{HOME}/intake/screens-*/*')):
        if p.lower().endswith(('.png', '.jpg', '.jpeg')) and not p.endswith('.source.json'):
            h = sha(p)
            side = p + '.source.json'  # frames extracted from a vault video: {asset_id, sha256, t}
            src_asset = json.load(open(side)) if os.path.exists(side) else {}
            seen.setdefault(h, dict(screen_id='intake_' + re.sub(r'\W+', '_', os.path.splitext(os.path.basename(p))[0]).lower(),
                asset_id=src_asset.get('asset_id'), asset_sha256=src_asset.get('sha256'), derived_at_s=src_asset.get('t'),
                src=p, feature=None, screen=None, persona='owner_intake', synthetic_data=None, personal_data_ocr=None, values=[]))
            seen[h]['source_checksum'] = h
    for h, v in seen.items():
        v['source_checksum'] = h
    return list(seen.values())


def main():
    os.makedirs(f'{OUT}/clean', exist_ok=True)
    index = []
    for s in sources():
        img, status = clean(s['src'])
        if status == 'manual' and s['screen_id'] in VERIFIED_NO_STATUS:
            status = 'verified-no-status-bar'
        out = f"{OUT}/clean/{s['screen_id']}.png"
        img.save(out, optimize=False)
        index.append({**s, 'clean_path': out, 'clean_status': status, 'clean_checksum': sha(out)})
        print(status, s['screen_id'])
    index.sort(key=lambda x: x['screen_id'])
    json.dump(index, open(f'{OUT}/index.json', 'w'), indent=1)
    c = {k: sum(1 for i in index if i['clean_status'] == k) for k in ('cleaned', 'manual', 'unsupported-size')}
    print(len(index), 'screens', c)


if __name__ == '__main__':
    main()
