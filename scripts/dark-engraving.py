"""
The empty shelf's engraving for the dark page, made from the light one.

The source (public/landing/EmptyLibrary.png) is dark ink on clear paper; on
the dark page its gaps showed black and its lettering vanished. This prints it
in negative: how dark each pixel is becomes how much gold it carries, and the
paper stays clear. Both outputs are 1120 px WebP (the page shows ≤ 40rem).

    python3 scripts/dark-engraving.py

Needs Pillow and NumPy.
"""
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent / 'public' / 'landing'
SIZE = (1120, 630)

source = Image.open(ROOT / 'EmptyLibrary.png').convert('RGBA').resize(SIZE, Image.LANCZOS)
source.save(ROOT / 'EmptyLibrary.webp', 'WEBP', quality=75, method=6)

pixels = np.asarray(source).astype(np.float32) / 255
rgb, alpha = pixels[..., :3], pixels[..., 3]
lightness = 0.2126 * rgb[..., 0] + 0.7152 * rgb[..., 1] + 0.0722 * rgb[..., 2]
# The engraving's own range runs from about 0.06 (ink) to 0.70 (paper).
ink = np.clip((0.70 - lightness) / (0.70 - 0.06), 0, 1) ** 0.85

gold = np.array([0xE9, 0xB0, 0x4C]) / 255
lit = np.array([0xF6, 0xD6, 0x8A]) / 255
out = np.zeros_like(pixels)
out[..., :3] = gold * (1 - ink[..., None] * 0.35) + lit * (ink[..., None] * 0.35)
out[..., 3] = ink * alpha
Image.fromarray((out * 255).astype(np.uint8), 'RGBA').save(
    ROOT / 'EmptyLibrary-dark.webp', 'WEBP', quality=75, method=6
)
