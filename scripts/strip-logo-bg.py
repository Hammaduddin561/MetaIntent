from PIL import Image

src = r"frontend\assets\logo.png"
img = Image.open(src).convert("RGBA")
pixels = img.load()
w, h = img.size

for y in range(h):
    for x in range(w):
        r, g, b, a = pixels[x, y]
        lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
        # dark charcoal tile
        if lum < 45 and max(r, g, b) < 70:
            pixels[x, y] = (0, 0, 0, 0)
            continue
        # near-neutral dark edge
        if lum < 55 and abs(r - g) < 12 and abs(g - b) < 12 and abs(r - b) < 12:
            pixels[x, y] = (0, 0, 0, 0)

bbox = img.getbbox()
if bbox:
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
    (r"frontend\assets\logo.png", 512),
    (r"frontend\assets\favicon.png", 256),
]:
    out = canvas.resize((size, size), Image.Resampling.LANCZOS)
    out.save(path, "PNG")
    print("wrote", path, out.size)
