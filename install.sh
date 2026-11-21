#!/bin/sh
# yousheng 技能安装器
#
# 任意电脑一条命令：
#   curl -fsSL https://raw.githubusercontent.com/yousheng776/yousheng/main/install.sh | sh
#
# 国内网络慢可以换成 CDN：
#   curl -fsSL https://cdn.jsdelivr.net/gh/yousheng776/yousheng@main/install.sh | sh
#
# 已经在仓库目录里时也可以直接跑：./install.sh
#
# 要求：DeepSeek Harness 已安装，Python 3.9 以上。其余全自动。
# 不需要本机有任何现成文件。

set -eu

REPO="yousheng776/yousheng"
BRANCH="main"
NAME="yousheng"
DSH_ROOT="${DSH_HOME:-$HOME/.dsh}"
DEST="$DSH_ROOT/skills/$NAME"

say() { printf '%s\n' "$*"; }
die() { printf '\n[失败] %s\n' "$*" >&2; exit 1; }

TMP=""
cleanup() { if [ -n "$TMP" ]; then rm -rf "$TMP"; fi; }
trap cleanup EXIT INT TERM

# ---- 1. 找到源码：本地目录，或下载 ----
SRC=""
case "${0:-}" in
  */install.sh|install.sh)
    d=$(cd "$(dirname "$0")" 2>/dev/null && pwd || true)
    if [ -n "$d" ] && [ -f "$d/SKILL.md" ]; then SRC="$d"; fi
    ;;
esac

if [ -z "$SRC" ]; then
  TMP=$(mktemp -d 2>/dev/null || mktemp -d -t ys) || die "无法创建临时目录"
  say "正在下载 yousheng ..."

  TARBALL="https://github.com/$REPO/archive/refs/heads/$BRANCH.tar.gz"
  MIRROR="${DSH_YOUSHENG_MIRROR:-}"

  got=0
  if command -v curl >/dev/null 2>&1; then
    if curl -fsSL --max-time 120 "$TARBALL" | tar -xz -C "$TMP" 2>/dev/null; then got=1; fi
    if [ "$got" -eq 0 ] && [ -n "$MIRROR" ]; then
      say "主站失败，改用镜像 ..."
      if curl -fsSL --max-time 120 "$MIRROR" | tar -xz -C "$TMP" 2>/dev/null; then got=1; fi
    fi
  fi

  if [ "$got" -eq 0 ] && command -v git >/dev/null 2>&1; then
    say "压缩包失败，改用 git clone ..."
    if git clone --depth 1 -q "https://github.com/$REPO.git" "$TMP/repo" 2>/dev/null; then
      SRC="$TMP/repo"
      got=1
    fi
  fi

  [ "$got" -eq 1 ] || die "下载失败。检查网络，或设置 DSH_YOUSHENG_MIRROR 指向一个 tar.gz 镜像地址后重试。"

  if [ -z "$SRC" ]; then
    for cand in "$TMP/$NAME-$BRANCH" "$TMP"/*/; do
      if [ -f "$cand/SKILL.md" ]; then SRC="$cand"; break; fi
    done
  fi
fi

[ -n "$SRC" ] && [ -f "$SRC/SKILL.md" ] || die "源码不完整，找不到 SKILL.md。"

# ---- 2. 装进 DSH 技能目录 ----
mkdir -p "$DSH_ROOT/skills" || die "无法创建 $DSH_ROOT/skills"

same=0
if [ -d "$DEST" ] && [ "$(cd "$SRC" && pwd -P)" = "$(cd "$DEST" && pwd -P)" ]; then same=1; fi

if [ "$same" -eq 1 ]; then
  say "已在 $DEST，跳过复制。"
else
  if [ -d "$DEST" ]; then
    say "发现旧版本，正在替换 ..."
    rm -rf "$DEST" || die "无法删除旧版本 $DEST"
  fi
  mkdir -p "$DEST"
  cp -R "$SRC/." "$DEST/" || die "复制失败"
  say "已安装到 $DEST"
fi

# ---- 3. Python 依赖 ----
PY=""
for cand in python3 python; do
  if command -v "$cand" >/dev/null 2>&1; then
    if "$cand" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 9) else 1)' >/dev/null 2>&1; then
      PY="$cand"
      break
    fi
  fi
done

if [ -z "$PY" ]; then
  say ""
  say "没找到 Python 3.9 以上。站点本身能打开，但 Q 版抠图和场景接入用不了。"
  say "装好 Python 3 之后再跑一次这条命令即可。"
  exit 0
fi

if "$PY" -c 'import PIL, numpy' >/dev/null 2>&1; then
  say "Pillow 和 numpy 已就绪。"
else
  say "正在安装 Pillow 和 numpy ..."
  if "$PY" -m pip install -q -r "$DEST/requirements.txt" 2>/dev/null; then
    say "依赖已装好。"
  elif "$PY" -m venv "$DEST/.venv" 2>/dev/null && \
       "$DEST/.venv/bin/python" -m pip install -q -r "$DEST/requirements.txt" 2>/dev/null; then
    say "系统 Python 不让直接装，已装进技能自带的 $DEST/.venv（脚本会自动使用它）。"
  else
    say ""
    say "依赖没装上。请手动执行："
    say "  $PY -m pip install pillow numpy"
    say "装好后再说一次技能就能用。"
    exit 0
  fi
fi

# ---- 4. 收尾提示 ----
say ""
say "安装完成。"
say ""
say "  1. DSH 会自动发现这个技能，不用重启。"
say "  2. 在 DSH 里说：用 yousheng 给《作品》的某角色做一个陪伴站，输出到 ~/Documents/xxx"
say "  3. 出 Q 版和陪伴场景要用豆包桌面端，这个没法自动装，需要你自己登录豆包。"
say ""
say "更新到最新版：再跑一次这条命令即可。"
