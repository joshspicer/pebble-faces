"""Makes a face's pictures for its settings page: python tools/pictures.py <face> <style>=<screenshot.png>...
Writes src/pkjs/pictures.js, each style's screenshot small, as a data: URL. Needs Pillow."""
import base64
import io
import sys
from pathlib import Path

from PIL import Image

face, pairs = sys.argv[1], [a.split('=', 1) for a in sys.argv[2:]]
lines = []
for style, shot in pairs:
    small = Image.open(shot).convert('RGB').resize((112, 112), Image.LANCZOS).quantize(24, Image.Quantize.MAXCOVERAGE, kmeans=3)
    png = io.BytesIO()
    small.save(png, 'PNG', optimize=True)
    lines.append(f"  {style}: 'data:image/png;base64,{base64.b64encode(png.getvalue()).decode()}'")
out = Path(__file__).resolve().parent.parent / 'faces' / face / 'src/pkjs/pictures.js'
out.write_text('// Each style, small, for the settings page (tools/pictures.py).\nmodule.exports = {\n' + ',\n'.join(lines) + '\n};\n')
print(out.stat().st_size, 'bytes')
