#!/usr/bin/env python3
"""把一套 Q 版拼成对照表，逐张核对官方立绘。

用法：
  python3 check_assets.py [项目目录]

做三件事：
1. 生成 assets/_contact_sheet.jpg。每套皮肤一行，行内横向排开该皮肤全部图。
2. 打印体检报告：尺寸、实心占比、主体有没有压到底边、白边有没有清干净。
3. assets/refs/ 里放 <皮肤>_full.jpg，就额外拼 assets/_compare_<皮肤>.jpg，
   左边官方立绘右边 Q 版，用来逐张对照。

只依赖 Pillow。
"""
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else Path.cwd()
CHAR = ROOT / "assets" / "char"
REFS = ROOT / "assets" / "refs"

THUMB_W, THUMB_H = 140, 204
PAD, LABEL_H, HEAD_W = 10, 20, 96
BASELINE = 895

FONT_CANDIDATES = [
    "/System/Library/Fonts/PingFang.ttc",
    "/System/Library/Fonts/Supplemental/Arial Unicode.ttf",
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    "C:/Windows/Fonts/msyh.ttc",
    "C:/Windows/Fonts/simhei.ttf",
]


def font(size):
    for p in FONT_CANDIDATES:
        try:
            return ImageFont.truetype(p, size)
        except Exception:
            continue
    return ImageFont.load_default()


def skin_of(path):
    """vow_calm.png -> vow；qipao_bow.png -> qipao；单段名字自成一套。"""
    parts = path.stem.split("_")
    return parts[0] if len(parts) > 1 else path.stem


def fit(im, w, h):
    s = min(w / im.width, h / im.height)
    return im.resize((max(1, int(im.width * s)), max(1, int(im.height * s))), Image.LANCZOS)


def audit(path):
    """体检。实心低于一成按占位图算，不再叠尺寸和贴底告警。"""
    im = Image.open(path)
    hist = im.split()[-1].histogram()
    total = float(im.width * im.height)
    opaque = hist[255] / total
    semi = sum(hist[24:232]) / total
    bbox = im.getbbox() or (0, 0, 0, 0)
    flags = []
    if "avatar" in path.stem:
        if im.size[0] < 360:
            flags.append(f"头像太小 {im.size}")
        return opaque, flags
    if opaque < 0.10:
        return opaque, ["还是占位图，没换成真图"]
    if im.size[0] != 640:
        flags.append(f"宽度不是 640，实际 {im.size}")
    if im.size[1] < 380:
        flags.append(f"高度只有 {im.size[1]}，可能被裁")
    if im.size[1] > 935:
        flags.append(f"高度 {im.size[1]}，和 935 的画布不一致，人物大小会跳")
    if semi > 0.6:
        flags.append(f"半透明占 {semi:.0%}，白边或雾没清干净")
    # 底部最后一行的实心宽度。很宽说明是平切面，脚被裁了；只有一小撮是脚底，正常
    last = im.crop((0, im.size[1] - 2, im.size[0], im.size[1])).split()[-1]
    wide = last.point(lambda v: 255 if v > 200 else 0).histogram()[255] / float(im.size[0])
    if wide > 0.20:
        flags.append(f"底部切面宽 {wide:.0%}，脚可能被裁")
    return opaque, flags


def main():
    if not CHAR.exists():
        print(f"没有 {CHAR}。先跑 scaffold.py 生成项目骨架。")
        return 1
    files = sorted(p for p in CHAR.glob("*.png") if not p.name.startswith("_"))
    if not files:
        print(f"{CHAR} 里没有 Q 版。")
        return 1

    groups = {}
    for p in files:
        groups.setdefault(skin_of(p), []).append(p)
    order = sorted(groups.items())
    cols = max(len(v) for _, v in order)
    rows = len(order)

    sheet_w = HEAD_W + cols * (THUMB_W + PAD) + PAD
    sheet_h = rows * (THUMB_H + LABEL_H + PAD) + PAD
    sheet = Image.new("RGB", (sheet_w, sheet_h), (20, 18, 24))
    d = ImageDraw.Draw(sheet)
    f_head, f_name = font(14), font(11)

    print(f"共 {len(files)} 张，{len(groups)} 套皮肤\n")
    problems = 0
    for ri, (skin, items) in enumerate(order):
        y = PAD + ri * (THUMB_H + LABEL_H + PAD)
        d.text((PAD, y + THUMB_H // 2), skin, fill=(214, 200, 172), font=f_head)
        thin = len(items) < 6
        print(f"[{skin}] {len(items)} 张" + ("  ⚠ 表情少于六种，她会一直是同一张脸" if thin else ""))
        if thin:
            problems += 1
        for ci, p in enumerate(sorted(items)):
            x = HEAD_W + ci * (THUMB_W + PAD)
            im = Image.open(p).convert("RGBA")
            opaque, flags = audit(p)
            print(f"  {p.name:<26} 实心 {opaque:.0%}"
                  + ("  ⚠ " + "，".join(flags) if flags else ""))
            problems += 1 if flags else 0
            thumb = fit(im, THUMB_W, THUMB_H)
            sheet.paste(thumb, (x + (THUMB_W - thumb.width) // 2,
                                y + THUMB_H - thumb.height), thumb)
            d.text((x, y + THUMB_H + 2), p.stem[:18], fill=(198, 190, 176), font=f_name)
        print()

    out = ROOT / "assets" / "_contact_sheet.jpg"
    sheet.save(out, quality=88)
    print(f"对照表：{out}   ({sheet.width}×{sheet.height})")

    if REFS.exists():
        for skin, items in order:
            ref = None
            for ext in (".jpg", ".png", ".jpeg", ".webp"):
                cand = REFS / f"{skin}_full{ext}"
                if cand.exists():
                    ref = cand
                    break
            if not ref:
                continue
            r = Image.open(ref).convert("RGB")
            h = 760
            r = r.resize((max(1, int(r.width * h / r.height)), h), Image.LANCZOS)
            q = Image.open(sorted(items)[0]).convert("RGBA").resize((420, 614), Image.LANCZOS)
            canvas = Image.new("RGB", (r.width + 440, h + 26), (24, 20, 26))
            canvas.paste(r, (0, 12))
            canvas.paste(q, (r.width + 12, 12 + (h - 614) // 2), q)
            d2 = ImageDraw.Draw(canvas)
            d2.text((6, h + 8), "official", fill=(190, 180, 160), font=f_name)
            d2.text((r.width + 16, h + 8), "chibi", fill=(190, 180, 160), font=f_name)
            path = ROOT / "assets" / f"_compare_{skin}.jpg"
            canvas.save(path, quality=90)
            print(f"并排：{path}")

    if problems:
        print(f"\n{problems} 张要处理。占位图先换真图，尺寸和贴底的用 process_ai.py 重跑，")
        print("半透明过多的也重跑，薄纱皮肤记得加 --soft-white。")
        return 1
    print("\n全部通过。")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
