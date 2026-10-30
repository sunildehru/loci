"""Render the Mnemoteca app icon: a shelf of books, one leaning."""
from pathlib import Path
from PIL import Image, ImageDraw

INK = (20, 33, 61, 255)
BRONZE = (176, 141, 87, 255)
S = 1024


def render(size: int) -> Image.Image:
    scale = size / S
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    r = int(180 * scale)
    d.rounded_rectangle([0, 0, size - 1, size - 1], radius=r, fill=INK)

    pad = int(210 * scale)
    base = size - pad
    span = base - pad

    heights = [0.54, 0.72, 0.60]
    widths = [0.11, 0.13, 0.10]
    gap = 0.035
    lean_w, lean_h, angle = 0.105, 0.68, 14

    group_w = (sum(widths) + gap * 3) * size + lean_w * size + lean_h * span * 0.24
    x = (size - group_w) / 2
    for hh, ww in zip(heights, widths):
        w = ww * size
        d.rectangle([x, base - hh * span, x + w, base], fill=BRONZE)
        x += w + gap * size

    lw, lh = int(lean_w * size), int(lean_h * span)
    L = 4 * max(lw, lh)
    layer = Image.new("RGBA", (L, L), (0, 0, 0, 0))
    ld = ImageDraw.Draw(layer)
    px, py = L // 2, int(L * 0.75)
    ld.rectangle([px, py - lh, px + lw, py], fill=BRONZE)
    rot = layer.rotate(-angle, center=(px, py), resample=Image.BICUBIC)
    img.paste(rot, (int(x) - px, int(base) - py), rot)

    d.rectangle([pad * 0.8, base + 0.035 * size, size - pad * 0.8, base + 0.05 * size], fill=BRONZE)
    return img


if __name__ == "__main__":
    icons_dir = Path(__file__).resolve().parent.parent / "src-tauri" / "icons"
    icons_dir.mkdir(parents=True, exist_ok=True)
    master = render(S)
    master.save(icons_dir / "icon.png")
    master.resize((32, 32), Image.LANCZOS).save(icons_dir / "32x32.png")
    master.resize((128, 128), Image.LANCZOS).save(icons_dir / "128x128.png")
    master.resize((256, 256), Image.LANCZOS).save(icons_dir / "128x128@2x.png")
    print("icons written")
