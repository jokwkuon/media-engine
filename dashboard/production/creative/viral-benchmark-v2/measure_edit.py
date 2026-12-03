"""Measure frame changes in the encoded approval clips."""
import json
import sys
from pathlib import Path

import cv2
import numpy as np

root = Path(sys.argv[1])
for lane, cut in (("dailygym",79),("gymscience",75)):
    video = root / f"{lane}-motion-test.mp4"
    capture = cv2.VideoCapture(str(video))
    previous = None
    changes = []
    frame = 0
    while True:
        ok, pixels = capture.read()
        if not ok:
            break
        frame += 1
        gray = cv2.cvtColor(cv2.resize(pixels,(180,320),interpolation=cv2.INTER_AREA),cv2.COLOR_BGR2GRAY)
        if previous is not None:
            changes.append({"frame":frame,"mean_luma_delta":float(cv2.absdiff(gray,previous).mean())})
        previous = gray
    capture.release()
    assert frame==120
    continuity = [r for r in changes if r["frame"]!=cut]
    payload = {"decoded_frames":frame,"camera_cut_frame":cut,
               "median_uncut_delta":float(np.median([r["mean_luma_delta"] for r in continuity])),
               "largest_uncut_deltas":sorted(continuity,key=lambda r:r["mean_luma_delta"],reverse=True)[:6],
               "per_frame":changes}
    (root/f"{lane}-decoded-motion.json").write_text(json.dumps(payload,indent=2)+"\n")
