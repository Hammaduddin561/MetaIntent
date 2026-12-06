from pathlib import Path

from PIL import Image

candidates = [
    Path("docs/screenshots/logo-source.jpg"),
    Path("docs/screenshots/logo.png"),
    Path("frontend/assets/logo.png"),
]
src = next(p for p in candidates if p.exists())
img = Image.open(src).convert("RGBA")
pixels = img.load()
w, h = img.size

for y in range(h):
    for x in range(w):
        r, g, b, a = pixels[x, y]
        lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
        # dark charcoal tile
        if lum < 48 and max(r, g, b) < 75:
            pixels[x, y] = (0, 0, 0, 0)
            continue
        # near-neutral dark edge
        if lum < 60 and abs(r - g) < 14 and abs(g - b) < 14 and abs(r - b) < 14:
            pixels[x, y] = (0, 0, 0, 0)

bbox = img.getbbox()
if not bbox:
    raise SystemExit("empty after strip")

pad = 24
left = max(0, bbox[0] - pad)
top = max(0, bbox[1] - pad)
right = min(w, bbox[2] + pad)
bottom = min(h, bbox[3] + pad)
img = img.crop((left, top, right, bottom))

side = max(img.size)
canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
ox = (side - img.size[0]) // 2
oy = (side - img.size[1]) // 2
canvas.paste(img, (ox, oy), img)

for path, size in [
    (Path("docs/icon.png"), 512),
    (Path("docs/screenshots/logo.png"), 512),
    (Path("frontend/assets/logo.png"), 512),
    (Path("frontend/assets/favicon.png"), 256),
]:
    out = canvas.resize((size, size), Image.Resampling.LANCZOS)
    path.parent.mkdir(parents=True, exist_ok=True)
    out.save(path, "PNG")
    print("wrote", path, out.size)
