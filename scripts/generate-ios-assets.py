#!/usr/bin/env python3
"""カメリコのアイコン一式を作る（Pillow だけで動く。文字は描かない）。

- 図柄の元: `resources/icon-1024.png`（images コマンドで作ったアイコン）。
  無いときは、同じ系統（アイボリー地に濃紺のレンズ）をその場で描く。
- iOS の AppIcon は透過を持てないので、必ず RGB にそろえる（App Store が透過PNGを弾くため）。
- 出力: resources/AppIcon.appiconset/*, resources/splash.png, icon-192.png, icon-512.png,
  apple-touch-icon.png, icon.svg

使い方: python3 scripts/generate-ios-assets.py
"""
from __future__ import annotations

import base64
import io
import json
import math
import os
import sys
from pathlib import Path

try:
    from PIL import Image, ImageDraw
except ImportError:  # pragma: no cover - CI では先に pip install する
    sys.exit("Pillow が必要です（pip install Pillow）")

ROOT = Path(__file__).resolve().parent.parent
OUT_ROOT = Path(os.environ.get("IOS_ASSETS_OUT") or ROOT)
RES_DIR = OUT_ROOT / "resources"
APPICON_DIR = RES_DIR / "AppIcon.appiconset"
ICON_SOURCE = Path(os.environ.get("ICON_SOURCE") or ROOT / "resources" / "icon-1024.png")

WEB_ICONS = {
    "icon-192.png": 192,
    "icon-512.png": 512,
    "apple-touch-icon.png": 180,
}
ICON_SIZE = 1024
SPLASH_SIZE = 2732
SPLASH_BG = (241, 239, 233)  # #f1efe9（styles.css の --bg と同じ）
IVORY = (250, 248, 243)
NAVY = (32, 45, 62)

APPICON_SPECS = [
    (20, 1, "iphone"), (20, 2, "iphone"), (20, 3, "iphone"),
    (29, 1, "iphone"), (29, 2, "iphone"), (29, 3, "iphone"),
    (40, 2, "iphone"), (40, 3, "iphone"),
    (60, 2, "iphone"), (60, 3, "iphone"),
    (20, 1, "ipad"), (20, 2, "ipad"),
    (29, 1, "ipad"), (29, 2, "ipad"),
    (40, 1, "ipad"), (40, 2, "ipad"),
    (76, 1, "ipad"), (76, 2, "ipad"),
    (83.5, 2, "ipad"),
    (1024, 1, "ios-marketing"),
]


def draw_icon(size=ICON_SIZE):
    """アイボリーの地に、濃紺のカメラレンズ（輪・ガラス・光の点）を描く。"""
    ss = 4
    big = size * ss
    img = Image.new("RGB", (big, big), IVORY)
    draw = ImageDraw.Draw(img)
    c = big / 2
    # 外周のリング
    r_outer = big * 0.34
    ring = big * 0.055
    draw.ellipse([c - r_outer, c - r_outer, c + r_outer, c + r_outer], outline=NAVY, width=int(ring))
    # 内側のリング
    r_inner = big * 0.225
    draw.ellipse([c - r_inner, c - r_inner, c + r_inner, c + r_inner], outline=NAVY, width=int(ring * 0.55))
    # ガラス（少し沈んだ面）
    r_glass = big * 0.155
    draw.ellipse([c - r_glass, c - r_glass, c + r_glass, c + r_glass], fill=(44, 62, 86))
    # 光の点
    r_dot = big * 0.052
    draw.ellipse([c - r_glass * 0.45 - r_dot, c - r_glass * 0.45 - r_dot,
                  c - r_glass * 0.45 + r_dot, c - r_glass * 0.45 + r_dot], fill=(233, 238, 245))
    # 絞りの刻み（12方向の短い線）
    for i in range(12):
        angle = i * math.pi / 6
        x1 = c + math.cos(angle) * r_inner
        y1 = c + math.sin(angle) * r_inner
        x2 = c + math.cos(angle) * (r_inner + big * 0.035)
        y2 = c + math.sin(angle) * (r_inner + big * 0.035)
        draw.line([x1, y1, x2, y2], fill=NAVY, width=int(big * 0.014))
    return img.resize((size, size), Image.LANCZOS)


def load_icon(size=ICON_SIZE):
    """元画像を読む（RGB・size 角）。透過はアイボリーに合成する。読めなければ描画に戻る。"""
    if ICON_SOURCE.exists():
        try:
            src = Image.open(ICON_SOURCE)
            if src.mode in ("RGBA", "LA") or "transparency" in src.info:
                src = src.convert("RGBA")
                flat = Image.new("RGB", src.size, IVORY)
                flat.paste(src, (0, 0), src)
                src = flat
            else:
                src = src.convert("RGB")
            if src.size != (size, size):
                src = src.resize((size, size), Image.LANCZOS)
            return src
        except Exception as exc:  # 壊れた画像でもビルドを止めない
            print(f"[assets] {ICON_SOURCE} を読めませんでした（{exc}）。描画アイコンで作ります。", file=sys.stderr)
    return draw_icon(size)


def write_appiconset(icon):
    APPICON_DIR.mkdir(parents=True, exist_ok=True)
    images = []
    written = []
    for point, scale, idiom in APPICON_SPECS:
        px = int(round(point * scale))
        size_label = f"{point:g}x{point:g}"
        name = f"AppIcon-{size_label}@{scale}x.png"
        icon.resize((px, px), Image.LANCZOS).save(APPICON_DIR / name, "PNG", optimize=True)
        images.append({"filename": name, "idiom": idiom, "scale": f"{scale}x", "size": size_label})
        written.append(name)
    (APPICON_DIR / "Contents.json").write_text(
        json.dumps({"images": images, "info": {"author": "xcode", "version": 1}}, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    return written


def rounded(icon, radius_ratio=0.225):
    size = icon.size[0]
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, size - 1, size - 1], radius=int(size * radius_ratio), fill=255)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(icon, (0, 0), mask)
    return out


def write_splash(icon):
    splash = Image.new("RGB", (SPLASH_SIZE, SPLASH_SIZE), SPLASH_BG)
    mark = rounded(icon.resize((560, 560), Image.LANCZOS))
    splash.paste(mark, ((SPLASH_SIZE - 560) // 2, (SPLASH_SIZE - 560) // 2 - 80), mark)
    path = RES_DIR / "splash.png"
    splash.save(path, "PNG", optimize=True)
    return path


def write_web_icons(icon):
    written = []
    for name, px in WEB_ICONS.items():
        icon.resize((px, px), Image.LANCZOS).save(OUT_ROOT / name, "PNG", optimize=True)
        written.append(name)
    buf = io.BytesIO()
    icon.resize((192, 192), Image.LANCZOS).save(buf, "PNG", optimize=True)
    encoded = base64.b64encode(buf.getvalue()).decode("ascii")
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192" width="192" height="192">\n'
        '  <title>カメリコ</title>\n'
        f'  <image href="data:image/png;base64,{encoded}" width="192" height="192"/>\n'
        '</svg>\n'
    )
    (OUT_ROOT / "icon.svg").write_text(svg, encoding="utf-8")
    written.append("icon.svg")
    return written


def main():
    RES_DIR.mkdir(parents=True, exist_ok=True)
    icon = load_icon()
    files = write_appiconset(icon)
    splash = write_splash(icon)
    web = write_web_icons(icon)
    print(f"作成: {APPICON_DIR / 'AppIcon-1024x1024@1x.png'}（{ICON_SIZE}x{ICON_SIZE}）")
    print(f"作成: {APPICON_DIR / 'Contents.json'}（{len(files)}種）")
    print(f"作成: {splash}（{SPLASH_SIZE}x{SPLASH_SIZE}）")
    print(f"作成: {', '.join(web)}")


if __name__ == "__main__":
    main()
