"""Generate the bundled PWA icons. Requires Pillow."""
from pathlib import Path
from PIL import Image, ImageDraw

directory = Path(__file__).resolve().parents[1] / "public" / "pwa"
directory.mkdir(parents=True, exist_ok=True)
for size in (192, 512):
    scale = 2048
    image = Image.new("RGB", (scale, scale), "#14532d")
    draw = ImageDraw.Draw(image)
    def box(values):
        return tuple(round(value * scale / 100) for value in values)
    draw.ellipse(box((30, 27, 70, 61)), fill="#86efac")
    draw.rectangle(box((28, 45, 72, 53)), fill="#14532d")
    draw.polygon([box((27, 48)), box((73, 48)), box((67, 72)), box((33, 72))], fill="#f0fdf4")
    for x in (41, 49, 57):
        draw.rounded_rectangle(box((x, 54, x + 3, 66)), radius=12, fill="#14532d")
    image.resize((size, size), Image.Resampling.LANCZOS).save(directory / f"icon-{size}.png")
