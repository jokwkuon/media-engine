"""Composite a real (cleaned) screen into a hand-holding-phone plate.

Screen quad = the largest near-black blob (the blank phone screen), corners from the extremes of x+y and x-y.
The screenshot is perspective-warped onto that quad and blended only where the plate is still near-black, so any
thumb or finger over the screen stays on top. A faint diagonal glare goes on last. Also rejects a plate whose quad
isn't phone-shaped (aspect off, or tiny), which catches most broken generations.

  comfy-venv python plates.py detect <plate.png>...                -> prints quad + verdict as JSON lines
  comfy-venv python plates.py composite <plate.png> <screen.png> <out.png>
"""
import json, sys
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage


def quad(plate):
    a = np.asarray(plate.convert('RGB')).astype(int)
    lum, sat = a.mean(axis=2), a.max(axis=2) - a.min(axis=2)
    dark = (lum < 26) & (sat < 22)
    dark = ndimage.binary_opening(dark, iterations=3)
    lab, n = ndimage.label(dark)
    if not n:
        return None, 'no dark region'
    sizes = ndimage.sum(dark, lab, range(1, n + 1))
    blob = ndimage.binary_fill_holes(lab == (1 + int(np.argmax(sizes))))  # holes = thumbs over the screen
    ys, xs = np.nonzero(blob)
    s, d = xs + ys, xs - ys
    tl, br = (xs[s.argmin()], ys[s.argmin()]), (xs[s.argmax()], ys[s.argmax()])
    tr, bl = (xs[d.argmax()], ys[d.argmax()]), (xs[d.argmin()], ys[d.argmin()])
    q = [tl, tr, br, bl]
    w = (np.hypot(tr[0] - tl[0], tr[1] - tl[1]) + np.hypot(br[0] - bl[0], br[1] - bl[1])) / 2
    h = (np.hypot(bl[0] - tl[0], bl[1] - tl[1]) + np.hypot(br[0] - tr[0], br[1] - tr[1])) / 2
    ratio, area = h / max(w, 1), blob.sum() / blob.size
    ok = 1.8 < ratio < 2.4 and area > 0.08  # phone screens are ~2.17:1 (874/402)
    return {'quad': [[int(x), int(y)] for x, y in q], 'ratio': round(float(ratio), 3), 'area': round(float(area), 3)}, ('ok' if ok else 'reject: not phone-shaped')


def coeffs(dst, src):
    """PIL PERSPECTIVE coefficients mapping output (dst quad) back to input (src quad)."""
    A, B = [], []
    for (x, y), (u, v) in zip(dst, src):
        A += [[x, y, 1, 0, 0, 0, -u * x, -u * y], [0, 0, 0, x, y, 1, -v * x, -v * y]]
        B += [u, v]
    return np.linalg.solve(np.array(A, float), np.array(B, float)).tolist()


def composite(plate_path, screen_path, out):
    plate = Image.open(plate_path).convert('RGB')
    info, verdict = quad(plate)
    if verdict != 'ok':
        raise SystemExit(f'{plate_path}: {verdict}')
    q = np.array(info['quad'], float)
    c = q.mean(axis=0)
    inner = (c + (q - c) * 0.975).tolist()  # leave the bezel edge: screen glass sits just inside the dark outline
    scr = Image.open(screen_path).convert('RGB')
    W, H = scr.size
    warped = scr.transform(plate.size, Image.PERSPECTIVE, coeffs(inner, [(0, 0), (W, 0), (W, H), (0, H)]), Image.BICUBIC)
    poly = Image.new('L', plate.size, 0)
    from PIL import ImageDraw
    ImageDraw.Draw(poly).polygon([tuple(p) for p in inner], fill=255)
    a = np.asarray(plate).astype(int)
    darkness = np.clip((40 - a.mean(axis=2)) / 20, 0, 1)  # 1 where the plate is screen-black, 0 on skin
    mask = (np.asarray(poly) / 255.0) * darkness
    mask = np.asarray(Image.fromarray((mask * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2))) / 255.0
    outa = a * (1 - mask[..., None]) + np.asarray(warped).astype(int) * mask[..., None]
    # glare: soft diagonal band across the glass only
    yy, xx = np.mgrid[0:plate.size[1], 0:plate.size[0]]
    band = np.exp(-(((xx - c[0]) * 0.8 + (yy - c[1]) * 0.6 + plate.size[0] * 0.12) / (plate.size[0] * 0.09)) ** 2) * 0.10
    outa = outa + 255 * (band * mask)[..., None]
    Image.fromarray(np.clip(outa, 0, 255).astype(np.uint8)).save(out)
    return info


if __name__ == '__main__':
    if sys.argv[1] == 'detect':
        for p in sys.argv[2:]:
            info, verdict = quad(Image.open(p))
            print(json.dumps({'plate': p, 'verdict': verdict, **(info or {})}))
    else:
        print(json.dumps(composite(*sys.argv[2:5])))
