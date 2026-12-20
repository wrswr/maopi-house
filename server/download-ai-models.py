#!/usr/bin/env python3
"""Download the optional AI photo-relief models into server/ai-models/.

  u2netp.onnx                  4.6 MB  rembg (danielgatis/rembg GitHub release v0.0.0)
  model_quantized.onnx         0.2 MB  Depth-Anything-V2-Small ONNX (onnx-community, Hugging Face)
  model_quantized.onnx_data   38.4 MB  its external weights (must sit beside the .onnx)

Usage:  python3 server/download-ai-models.py
Then:   pip install onnxruntime pillow numpy
Start:  node server/server.js        (AI worker spawns lazily on first photo)
Disable with AI_RELIEF=0. Models are gitignored; do not commit them.
"""
import os
import sys
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "ai-models")
FILES = [
    ("u2netp.onnx",
     "https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx"),
    ("model_quantized.onnx",
     "https://huggingface.co/onnx-community/depth-anything-v2-small-ONNX/resolve/main/onnx/model_quantized.onnx"),
    ("model_quantized.onnx_data",
     "https://huggingface.co/onnx-community/depth-anything-v2-small-ONNX/resolve/main/onnx/model_quantized.onnx_data"),
]


def main():
    os.makedirs(OUT, exist_ok=True)
    for name, url in FILES:
        dst = os.path.join(OUT, name)
        if os.path.exists(dst) and os.path.getsize(dst) > 10000:
            print("skip (exists)", name, os.path.getsize(dst))
            continue
        print("downloading", name, "from", url)
        urllib.request.urlretrieve(url, dst)
        print("  ->", dst, os.path.getsize(dst), "bytes")
    print("done. pip install onnxruntime pillow numpy, then node server/server.js")


if __name__ == "__main__":
    sys.exit(main())
