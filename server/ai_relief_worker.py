#!/usr/bin/env python3
"""Optional AI photo-relief worker: rembg u2netp matting + Depth-Anything-V2-Small depth.

Protocol: one JSON object per stdin line {"id":..., "imageDataUrl":"data:image/...;base64,..."}
          one JSON object per stdout line {"id":..., "ok":true, "mask":"data:image/png;base64,...",
          "depth":"data:image/png;base64,...", "ms":123, "models":[...]}
Models live in server/ai-models/ (see download-ai-models.py); they are NOT in git.
Requires: pip install onnxruntime pillow numpy   (CPU only, ~3s/photo on a desktop CPU)
The main Node server stays zero-dependency; this worker is spawned lazily and
only when AI_RELIEF is not disabled. If it cannot start, the game falls back
to the local heuristic relief.
"""
import base64
import io
import json
import os
import sys
import time

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
MODELS_DIR = os.environ.get("AI_MODELS_DIR", os.path.join(HERE, "ai-models"))
MASK_MODEL = os.path.join(MODELS_DIR, "u2netp.onnx")
DEPTH_MODEL = os.path.join(MODELS_DIR, "model_quantized.onnx")
MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32)
STD = np.array([0.229, 0.224, 0.225], dtype=np.float32)

_sessions = {}


def session(path):
    if path not in _sessions:
        import onnxruntime as ort

        opts = ort.SessionOptions()
        opts.intra_op_num_threads = max(1, min(4, os.cpu_count() or 2))
        _sessions[path] = ort.InferenceSession(
            path, sess_options=opts, providers=["CPUExecutionProvider"]
        )
    return _sessions[path]


def crop_letterbox(im):
    """Crop uniform near-black/near-white bars; returns (image, box)."""
    w, h = im.size
    a = np.asarray(im)
    bar = (a.max(axis=2) < 28) | (a.min(axis=2) > 242)
    col = bar.mean(axis=0) > 0.96
    row = bar.mean(axis=1) > 0.96
    l = r = t = b = 0
    while l < w * 0.2 and col[l]:
        l += 1
    while r < w * 0.2 and col[w - 1 - r]:
        r += 1
    while t < h * 0.2 and row[t]:
        t += 1
    while b < h * 0.2 and row[h - 1 - b]:
        b += 1
    if w - l - r > w * 0.5 and h - t - b > h * 0.5 and (l or r or t or b):
        return im.crop((l, t, w - r, h - b)), (l, t, w - r, h - b)
    return im, (0, 0, w, h)


def prep(im, size):
    a = np.asarray(im.resize((size, size), Image.BILINEAR)).astype(np.float32) / 255.0
    a = (a - MEAN) / STD
    return a.transpose(2, 0, 1)[None].astype(np.float32)


def run_mask(im):
    s = session(MASK_MODEL)
    out = s.run(None, {s.get_inputs()[0].name: prep(im, 320)})[0][0, 0]
    lo, hi = float(out.min()), float(out.max())
    m = (out - lo) / (hi - lo + 1e-9)
    return Image.fromarray((m * 255).astype(np.uint8)).resize(im.size, Image.BILINEAR)


def run_depth(im):
    s = session(DEPTH_MODEL)
    out = np.squeeze(s.run(None, {s.get_inputs()[0].name: prep(im, 518)})[0])
    lo, hi = np.percentile(out, [2, 98])
    d = np.clip((out - lo) / (hi - lo + 1e-9), 0, 1)
    return Image.fromarray((d * 255).astype(np.uint8)).resize(im.size, Image.BILINEAR)


def to_data_url(gray_full, max_side=320):
    im = gray_full.copy()
    im.thumbnail((max_side, max_side), Image.BILINEAR)
    buf = io.BytesIO()
    im.save(buf, format="PNG", optimize=True)
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()


def process(image_data_url):
    t0 = time.time()
    head, _, b64 = image_data_url.partition(",")
    if "base64" not in head:
        raise ValueError("imageDataUrl must be base64 data URL")
    raw = base64.b64decode(b64)
    if len(raw) > 8 * 1024 * 1024:
        raise ValueError("image too large (>8MB)")
    im = Image.open(io.BytesIO(raw)).convert("RGB")
    if max(im.size) > 1600:
        im.thumbnail((1600, 1600), Image.BILINEAR)
    cropped, box = crop_letterbox(im)
    mask_c = run_mask(cropped)
    depth_c = run_depth(cropped)
    # Paste back into original coordinates so the client can sample with its
    # own letterbox crop and stay aligned.
    mask_full = Image.new("L", im.size, 0)
    mask_full.paste(mask_c, (box[0], box[1]))
    depth_full = Image.new("L", im.size, 0)
    depth_full.paste(depth_c, (box[0], box[1]))
    cover = float((np.asarray(mask_c) > 127).mean())
    return {
        "ok": True,
        "mask": to_data_url(mask_full),
        "depth": to_data_url(depth_full),
        "cover": round(cover, 4),
        "ms": int((time.time() - t0) * 1000),
        "models": ["u2netp(rembg)", "depth-anything-v2-small-quantized"],
    }


def main():
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        req = {}
        try:
            req = json.loads(line)
            if req.get("ping"):
                missing = [p for p in (MASK_MODEL, DEPTH_MODEL) if not os.path.exists(p)]
                resp = {"id": req.get("id"), "ok": not missing,
                        "error": ("missing models: " + ", ".join(missing)) if missing else None}
            else:
                resp = {"id": req.get("id"), **process(req.get("imageDataUrl", ""))}
        except Exception as e:  # keep worker alive, report per-request
            resp = {"id": req.get("id"), "ok": False, "error": str(e)[:300]}
        sys.stdout.write(json.dumps(resp) + "\n")
        sys.stdout.flush()


if __name__ == "__main__":
    main()
