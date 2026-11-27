#!/usr/bin/env python3
"""把豆包出的白底 Q 版处理成站点用的透明 PNG。

单张：
  python3 process_ai.py raw.png --out assets/char/vow_calm.png

批量（一套皮肤一次跑完，推荐）：
  python3 process_ai.py doubao_inbox/vow_*.png --outdir assets/char

带薄纱的皮肤加 --soft-white，白纱保留半透明，叠在深色场景上更像纱：
  python3 process_ai.py vow_calm.png --out assets/char/vow_calm.png --soft-white

只依赖 Pillow。做四件事：白底转透明、去白边、裁水印、统一 640×935。
"""
import argparse
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps

W, H = 640, 935           # 画布
BODY_W, BODY_H = 600, 845  # 主体最大占用
BASELINE = 895             # 主体底边对齐线，下方 40px 留给桌子遮挡
DEFAULT_WATERMARK = 96     # 豆包水印常见高度


def _work_size(im, long_side=900):
    """缩到工作尺寸再算，泛洪快，结果不受影响。"""
    w, h = im.size
    if max(w, h) <= long_side:
        return im
    s = long_side / max(w, h)
    return im.resize((max(1, int(w * s)), max(1, int(h * s))), Image.LANCZOS)


def cut_white(im):
    """白底转透明。

    从画布四边泛洪，只吃掉连到外部的白。泛洪在描边处停下，所以薄纱
    围住的内部白不会被整块挖空。背景再膨胀 1px，把边缘残白一起清掉。
    """
    im = _work_size(im)
    w, h = im.size
    work = im.copy()
    sentinel = (255, 0, 255)
    step = max(8, min(w, h) // 40)
    seeds = [(x, 0) for x in range(0, w, step)] + [(x, h - 1) for x in range(0, w, step)]
    seeds += [(0, y) for y in range(0, h, step)] + [(w - 1, y) for y in range(0, h, step)]
    for xy in seeds:
        try:
            ImageDraw.floodfill(work, xy, sentinel, thresh=26)
        except Exception:
            pass

    r, g, b = work.split()
    hit = ImageChops.multiply(
        r.point(lambda v: 255 if v > 250 else 0),
        ImageChops.multiply(g.point(lambda v: 255 if v < 8 else 0),
                            b.point(lambda v: 255 if v > 250 else 0)))
    bg = hit.point(lambda v: 255 if v > 200 else 0)
    bg = bg.filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.GaussianBlur(0.6))
    return im.convert("RGBA"), ImageOps.invert(bg)


def soft_white(rgba, k=9, keep=150):
    """把被主体围住的小块纯白降成半透明。

    发缝、指缝、薄纱间隙泛洪进不去，会留成实心白块。开运算把大块白
    （婚纱、白丝）留下，剩下的小块降 alpha，看起来像纱而不是补丁。
    """
    rgb = rgba.convert("RGB")
    r, g, b = rgb.split()
    near = ImageChops.multiply(
        r.point(lambda v: 255 if v > 244 else 0),
        ImageChops.multiply(g.point(lambda v: 255 if v > 244 else 0),
                            b.point(lambda v: 255 if v > 244 else 0)))
    a = rgba.split()[-1]
    near = ImageChops.multiply(near, a.point(lambda v: 255 if v > 16 else 0))
    big = near.filter(ImageFilter.MinFilter(k)).filter(ImageFilter.MaxFilter(k))
    holes = ImageChops.subtract(near, big)
    if not holes.getbbox():
        return rgba, 0.0
    holes = holes.filter(ImageFilter.GaussianBlur(1.1))
    drop = holes.point(lambda v: v * (255 - keep) // 255)
    out = rgba.copy()
    out.putalpha(ImageChops.subtract(a, drop))
    share = sum(holes.histogram()[32:]) / float(rgba.size[0] * rgba.size[1])
    return out, share


def trim_watermark(rgba, crop_bottom):
    """裁掉底部水印。

    水印是浅灰细字，面积小；脚是大块实心。按裁切带里的实心占比判断：
    低就裁，高说明脚在那儿，跳过并提醒。
    """
    if not crop_bottom:
        return rgba, "不裁"
    w, h = rgba.size
    if h <= crop_bottom + 40:
        return rgba, "图太矮，不裁"
    band = rgba.crop((0, h - crop_bottom, w, h)).split()[-1]
    solid = band.point(lambda v: 255 if v > 200 else 0)
    opaque = solid.histogram()[255] / float(w * crop_bottom)
    if opaque > 0.06:
        return rgba, f"底部有大块主体（{opaque:.0%}），跳过裁切以免切脚"
    return rgba.crop((0, 0, w, h - crop_bottom)), f"裁掉底部 {crop_bottom}px 水印"


def place(rgba):
    """统一到 640×935，底边压在基线上。"""
    bbox = rgba.getbbox()
    if bbox:
        rgba = rgba.crop((max(0, bbox[0] - 4), max(0, bbox[1] - 4),
                          min(rgba.size[0], bbox[2] + 4), min(rgba.size[1], bbox[3] + 4)))
    cw, ch = rgba.size
    scale = min(BODY_W / cw, BODY_H / ch)
    nw, nh = max(1, int(cw * scale)), max(1, int(ch * scale))
    rgba = rgba.resize((nw, nh), Image.LANCZOS)
    canvas = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    canvas.alpha_composite(rgba, ((W - nw) // 2, BASELINE - nh))
    return canvas


def face_crop(canvas, size=360):
    """取正脸，方形补边，不拉伸。"""
    bbox = canvas.getbbox()
    if not bbox:
        return Image.new("RGBA", (size, size), (0, 0, 0, 0))
    top, bottom = bbox[1], bbox[3]
    head_h = max(60, int((bottom - top) * 0.40))
    cx = (bbox[0] + bbox[2]) // 2
    half = max(head_h // 2, int((bbox[2] - bbox[0]) * 0.30))
    crop = canvas.crop((cx - half, top, cx + half, top + head_h * 2))
    return ImageOps.pad(crop, (size, size), color=(0, 0, 0, 0), centering=(0.5, 0.0))


def report(canvas, label):
    bbox = canvas.getbbox() or (0, 0, 0, 0)
    hist = canvas.split()[-1].histogram()
    total = float(W * H)
    opaque = hist[255] / total
    semi = sum(hist[24:232]) / total
    flags = []
    if bbox[3] >= H - 4:
        flags.append("主体顶到画布底边，脚可能被裁")
    if opaque < 0.12:
        flags.append("实心面积过小，可能抠太狠")
    if semi > 0.55:
        flags.append("半透明面积过大，白边或雾没清干净")
    print(f"  {label}  包围盒 {bbox}  实心 {opaque:.0%}"
          + ("" if not flags else "  ⚠ " + "；".join(flags)))


def handle(src, dst, watermark, avatar=None, soft=False):
    raw = Image.open(src)
    try:
        raw = ImageOps.exif_transpose(raw)
    except Exception:
        pass
    already = raw.mode in ("RGBA", "LA") or "transparency" in raw.info
    if already:
        # 已经抠好的图不要再跑泛洪，透明区会被当成主体
        rgba = raw.convert("RGBA")
        alpha = rgba.split()[-1]
        if alpha.getextrema()[0] < 255:
            print(f"  {Path(src).name} 已带透明通道，只做裁切和统一尺寸")
            rgba.putalpha(alpha)
            im = None
        else:
            already = False
    if not already:
        im = raw.convert("RGB")
        rgba, alpha = cut_white(im)
        rgba.putalpha(alpha)
    if soft:
        rgba, share = soft_white(rgba)
        if share:
            print(f"  薄纱白软化 {share:.1%}")
    bbox = rgba.getbbox()
    if bbox:
        rgba = rgba.crop(bbox)
    if already:
        note = "已处理过，跳过水印裁切"
    else:
        rgba, note = trim_watermark(rgba, watermark)
    canvas = place(rgba)
    dst = Path(dst)
    dst.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(dst)
    print(f"  {Path(src).name} -> {dst}  ({note})")
    report(canvas, dst.name)
    if avatar:
        avatar = Path(avatar)
        avatar.parent.mkdir(parents=True, exist_ok=True)
        face_crop(canvas).save(avatar)
        print(f"  头像 -> {avatar}")


def main():
    ap = argparse.ArgumentParser(description="白底 Q 版转透明 PNG，统一 640×935")
    ap.add_argument("inputs", nargs="+", help="白底原图，通配符交给 shell 展开")
    ap.add_argument("--out", default=None, help="单张输出路径")
    ap.add_argument("--outdir", default=None, help="批量输出目录")
    ap.add_argument("--watermark", type=int, default=DEFAULT_WATERMARK,
                    help=f"底部裁切高度，默认 {DEFAULT_WATERMARK}，0 不裁")
    ap.add_argument("--soft-white", action="store_true", help="薄纱皮肤：小块纯白降成半透明")
    ap.add_argument("--avatar", default=None, help="单张模式的头像输出路径")
    args = ap.parse_args()

    if args.outdir:
        outdir = Path(args.outdir)
        for src in args.inputs:
            handle(src, outdir / (Path(src).stem + ".png"), args.watermark, soft=args.soft_white)
        print(f"完成 {len(args.inputs)} 张 -> {outdir}")
        return 0

    if not args.out:
        print("单张要 --out，批量要 --outdir。")
        return 1
    if len(args.inputs) > 1:
        print("多张输入请配 --outdir，避免互相覆盖。")
        return 1
    handle(args.inputs[0], args.out, args.watermark, args.avatar, args.soft_white)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
