"""Draws a face's own fonts ahead of time: python tools/glyphs.py <face>...

Each line of faces/<face>/fonts.txt is a resource, a .ttf in fonts/, a size in px, and the letters it needs (between
bars if they have a space): `BIG inter-700 94 0123456789`. A letter spacing may follow the size: `30+2`. Writes
resources/<RESOURCE>.bin, which core/c/glyphs.c reads. Needs skia-python and numpy.
"""
import struct
import sys
from pathlib import Path

import numpy as np
import skia

ROOT = Path(__file__).resolve().parent.parent


def glyph(font, letter, size):
    """The letter's ink as the watch draws it, on or off, and where it sits from the pen on the baseline."""
    side, pen = int(size * 3), int(size)
    surface = skia.Surface(side, side)
    surface.getCanvas().drawString(letter, pen, pen * 2, font, skia.Paint(Color=0xFFFFFFFF))
    mask = surface.toarray()[:, :, 3] > 127
    if not mask.any():
        return np.zeros((0, 0), bool), 0, 0
    ys, xs = np.where(mask.any(1))[0], np.where(mask.any(0))[0]
    return mask[ys[0]:ys[-1] + 1, xs[0]:xs[-1] + 1], xs[0] - pen, ys[0] - pen * 2


def resource(ttf, size, spacing, letters):
    font = skia.Font(skia.Typeface.MakeFromFile(str(ROOT / 'fonts' / f'{ttf}.ttf')), size)
    font.setEdging(skia.Font.Edging.kAlias)
    font.setSubpixel(False)
    heads, bits = b'', b''
    for letter in sorted(set(letters)):
        mask, left, top = glyph(font, letter, size)
        h, w = mask.shape
        advance = round((font.measureText(letter) + spacing) * 16)
        heads += struct.pack('<HBBbbHH', ord(letter), w, h, left, top, advance, len(bits))
        bits += np.packbits(mask.reshape(-1), bitorder='little').tobytes()
    return struct.pack('<HH', len(set(letters)), 0) + heads + bits


for face in sys.argv[1:]:
    folder = ROOT / 'faces' / face
    for line in (folder / 'fonts.txt').read_text().splitlines():
        name, ttf, size, letters = line.split(' ', 3)
        size, _, spacing = size.partition('+')
        data = resource(ttf, int(size), int(spacing or 0), letters.strip('|'))
        (folder / 'resources').mkdir(exist_ok=True)
        (folder / 'resources' / f'{name}.bin').write_bytes(data)
        print(face, name, len(data), 'bytes')
