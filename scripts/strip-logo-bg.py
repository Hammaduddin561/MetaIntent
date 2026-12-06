from pathlib import Path

from PIL import Image

candidates = [
    Path("docs/screenshots/logo-source.jpg"),
    Path("frontend/assets/logo.png"),
    Path("docs/screenshots/logo.png"),
]
src = next(p for p in candidates if p.exists())
img = Image.open(src).convert("RGBA")
pixels = img.load()
w, h = img.size


def is_background(r: int, g: int, b: int, a: int) -> bool:
    if a < 8:
        return True
    lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
    sat = max(r, g, b) - min(r, g, b)
    # charcoal / near-black plate + dark fringe
    if lum < 70 and sat < 40:
        return True
    if a < 45 and lum < 110:
        return True
    return False


for y in range(h):
    for x in range(w):
        r, g, b, a = pixels[x, y]
        if is_background(r, g, b, a):
            pixels[x, y] = (0, 0, 0, 0)
            continue
        lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
        sat = max(r, g, b) - min(r, g, b)
        # drop muddy leftover AA that reads as a square plate
        if lum < 100 and sat < 50:
            pixels[x, y] = (0, 0, 0, 0)

bbox = img.getbbox()
if not bbox:
    raise SystemExit("empty after strip")

pad = 8
left = max(0, bbox[0] - pad)
top = max(0, bbox[1] - pad)
right = min(w, bbox[2] + pad)
bottom = min(h, bbox[3] + pad)
cropped = img.crop((left, top, right, bottom))

cw, ch = cropped.size
side = max(cw, ch) + 16
canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
canvas.paste(cropped, ((side - cw) // 2, (side - ch) // 2), cropped)
final = canvas.resize((512, 512), Image.Resampling.LANCZOS)

px = final.load()
for y in range(512):
    for x in range(512):
        r, g, b, a = px[x, y]
        if a == 0:
            continue
        lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
        sat = max(r, g, b) - min(r, g, b)
        if lum < 100 and sat < 50:
            px[x, y] = (0, 0, 0, 0)

for path, size in [
    (Path("docs/icon.png"), 512),
    (Path("docs/screenshots/logo.png"), 512),
    (Path("frontend/assets/logo.png"), 512),
    (Path("frontend/assets/favicon.png"), 256),
]:
    out = final.resize((size, size), Image.Resampling.LANCZOS)
    path.parent.mkdir(parents=True, exist_ok=True)
    out.save(path, "PNG")
    print("wrote", path, out.size)
