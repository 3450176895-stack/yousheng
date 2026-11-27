#!/usr/bin/env python3
"""交付前总检：台词、图片、场景有没有留下模板的东西。

用法：
  python3 check_site.py [项目目录]

查五样：
1. js/persona.js 里还剩多少条〔待填〕。
2. assets/char 里还有没有占位图（实心面积低于一成）。
3. assets/scenes 里四张室内背景齐不齐，有没有还是模板自带的。
4. 页面文案里有没有模板角色的名字和编号。
5. 图片文件是不是都能打开。

只依赖 Pillow。
"""
import hashlib
import json
import os
import re
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else Path.cwd()
_SKILLS = Path(os.environ.get("DSH_HOME") or (Path.home() / ".dsh")) / "skills"
SKILL = next((p for p in (_SKILLS / "yousheng-new", _SKILLS / "yousheng") if (p / "templates").is_dir()),
             _SKILLS / "yousheng-new")
TPL_SCENES = SKILL / "templates" / "site" / "assets" / "scenes"
TPL_WORDS = ["格芮芙", "MBCC-S-214", "鬼新娘", "无期迷途", "管风琴", "局长"]
# 别人角色的设定。出现在任何角色站里都是错的，不分角色。
BAN_WORDS = ["婚礼", "婚纱", "婚房", "教堂", "誓词", "雅思", "门德尔松",
             "火漆", "狂厄", "永夜", "奇诡话剧", "局长", "鬼新娘"]
ROOMS = ["cafe", "library", "classroom", "home"]

errors, notes = [], []


def md5(path):
    h = hashlib.md5()
    h.update(path.read_bytes())
    return h.hexdigest()


def check_text():
    p = ROOT / "js" / "persona.js"
    if not p.exists():
        errors.append("找不到 js/persona.js")
        return
    body = p.read_text(encoding="utf-8")
    for k in ("skins", "scenes", "chips", "idleLines", "modules"):
        if k + ":" not in body:
            errors.append(f"persona.js 缺 {k}，第零步没盘点完就开工了")
    todo = body.count("〔待填〕")
    if todo:
        errors.append(f"台词还有 {todo} 条是〔待填〕，一条都没重写就交付了")

    meta = {}
    if (ROOT / "character.json").exists():
        try:
            meta = json.loads((ROOT / "character.json").read_text(encoding="utf-8"))
        except Exception:
            meta = {}
    name = meta.get("character", "")
    for f in list((ROOT / "js").glob("*.js")) + [ROOT / "index.html"]:
        if not f.exists():
            continue
        text = f.read_text(encoding="utf-8")
        for w in TPL_WORDS:
            if w and w != name and w in text:
                notes.append(f"{f.name} 里出现模板词「{w}」，确认该不该留")
        for w in BAN_WORDS:
            if w and w != name and w in text:
                errors.append(f"{f.name} 里出现「{w}」，这是别人角色的设定，必须换掉")


def modules_blob():
    p = ROOT / "js" / "persona.js"
    if not p.exists():
        return ""
    t = p.read_text(encoding="utf-8")
    i = t.find("modules: [")
    if i < 0:
        return ""
    depth = 0
    for j in range(i + len("modules: "), len(t)):
        c = t[j]
        if c == "[":
            depth += 1
        elif c == "]":
            depth -= 1
            if depth == 0:
                return t[i:j + 1]
    return t[i:]


def check_modules():
    blob = modules_blob()
    if not blob:
        errors.append("persona.js 里没有 modules，专属互动一个都没配，别拿通用按钮交付")
        return
    n = blob.count("type:")
    if n < 2:
        errors.append(f"专属互动只有 {n} 个。每个角色配两到三个，按人设写")
    for w in ("管风琴", "火漆", "奇诡话剧"):
        if w in blob:
            errors.append(f"modules 里还留着模板的「{w}」。这套互动是别的角色的，必须整组换掉")


def check_chars():
    char = ROOT / "assets" / "char"
    if not char.exists():
        errors.append("没有 assets/char，Q 版还没放进来")
        return
    placeholders = []
    for p in sorted(char.glob("*.png")):
        try:
            im = Image.open(p)
        except Exception:
            errors.append(f"{p.name} 打不开")
            continue
        if p.stem.startswith("avatar"):
            continue
        if im.width * im.height == 0:
            continue
        im = im.convert("RGBA")
        hist = im.split()[-1].histogram()
        if hist[255] / float(im.width * im.height) < 0.10:
            placeholders.append(p.name)
    if placeholders:
        errors.append(f"{len(placeholders)} 张还是占位图：" + "、".join(placeholders[:6]))


def check_scenes():
    scenes = ROOT / "assets" / "scenes"
    if not scenes.exists():
        errors.append("没有 assets/scenes")
        return
    body = (ROOT / "js" / "persona.js").read_text(encoding="utf-8")
    m = re.search(r"scenes: \[([\s\S]*?)\n    \]", body)
    imgs = re.findall(r"img: '([^']+)'", m.group(1)) if m else []
    if not imgs:
        errors.append("persona.js 的 scenes 里一张图都没配")
        return
    for rel in imgs:
        f = ROOT / rel
        if not f.exists():
            errors.append(f"场景图缺失：{rel}")
            continue
        tpl = TPL_SCENES / f.name
        if tpl.exists() and md5(f) == md5(tpl):
            errors.append(f"{f.name} 还是模板示例图，按角色重画一张")


def main():
    check_text()
    check_modules()
    check_chars()
    check_scenes()

    for e in errors:
        print("✗ " + e)
    for n in notes:
        print("· " + n)

    if errors:
        print(f"\n{len(errors)} 项没过。按顺序改完再跑一次。")
        return 1
    print("\n交付项通过。起服务看一眼再发：")
    print(f"  cd {ROOT} && python3 -m http.server 8781")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
