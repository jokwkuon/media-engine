"""Probe OpenCV Zoo person and pose coverage on local visual review stills."""
import argparse
import hashlib
import json
import sys
import time
from pathlib import Path

import cv2


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model_directory", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("images", type=Path, nargs="+")
    args = parser.parse_args()
    sys.path.insert(0, str(args.model_directory.resolve()))
    from mp_persondet import MPPersonDet
    from mp_pose import MPPose

    class PersonDetector(MPPersonDet):
        def _postprocess(self, blobs, *args):
            # OpenCV 5 can return the ONNX heads in a different order.
            outputs = {blob.shape[-1]: blob for blob in blobs}
            return super()._postprocess([outputs[12], outputs[1]], *args)

    class PoseEstimator(MPPose):
        def _postprocess(self, blobs, *args):
            outputs = {blob.size: blob for blob in blobs}
            return super()._postprocess([outputs[size] for size in (195, 1, 65536, 159744, 117)], *args)

    detector_path = args.model_directory / "person_detection_mediapipe_2023mar.onnx"
    pose_path = args.model_directory / "pose_estimation_mediapipe_2023mar.onnx"
    cv2.setNumThreads(2)
    detector = PersonDetector(str(detector_path))
    pose = PoseEstimator(str(pose_path))
    reports = []
    for path in args.images:
        started = time.monotonic()
        image = cv2.imread(str(path))
        if image is None:
            raise ValueError(f"Unable to decode {path}")
        people = detector.infer(image)
        subjects = []
        for person in people:
            inferred = pose.infer(image, person)
            if inferred is None:
                subjects.append({"status": "uncertain", "reason": "Pose model returned no estimate"})
                continue
            _, landmarks, _, _, _, confidence = inferred
            wrists_and_ankles = {
                name: {"visibility": round(float(landmarks[index, 3]), 3),
                       "presence": round(float(landmarks[index, 4]), 3)}
                for name, index in (("leftWrist", 15), ("rightWrist", 16), ("leftAnkle", 27), ("rightAnkle", 28))
            }
            subjects.append({"status": "estimated", "confidence": round(float(confidence), 3),
                             "joints": wrists_and_ankles})
        reports.append({"image": str(path), "detectedPeople": len(people), "subjects": subjects,
                        "wallSeconds": round(time.monotonic() - started, 3)})
    models = {}
    for path in (detector_path, pose_path):
        with path.open("rb") as source:
            models[path.name] = hashlib.file_digest(source, "sha256").hexdigest()
    args.output.write_text(json.dumps({"source": "https://github.com/opencv/opencv_zoo", "modelHashes": models,
                                       "scope": "2D coverage on generated stills, no calibrated pose or contact ground truth",
                                       "reports": reports}, indent=2) + "\n")


if __name__ == "__main__":
    main()
