"""Measure image changes across every extracted frame, independent of shot labels."""
import csv
from pathlib import Path
import cv2
import numpy as np
root = Path(__file__).resolve().parents[1]
for folder in sorted((root/'references').iterdir()):
    previous = None
    with (folder/'frame-metrics.csv').open('w') as handle:
        writer = csv.writer(handle)
        writer.writerow(['frame_zero_based','time_seconds','mean_luma','mean_abs_diff','motion_pixels_pct'])
        for index, path in enumerate(sorted((folder/'frames').glob('*.jpg'))):
            pixels = cv2.imread(str(path), cv2.IMREAD_GRAYSCALE)
            delta = cv2.absdiff(previous, pixels) if previous is not None else np.zeros_like(pixels)
            writer.writerow([index, f'{index/30:.6f}', f'{pixels.mean():.4f}', f'{delta.mean():.4f}', f'{100*np.mean(delta>24):.4f}'])
            previous = pixels
