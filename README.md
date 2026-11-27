# yousheng · 角色陪伴网站生成器

用角色名和作品 IP 生成一个本地运行的陪伴式角色网站。

技能包不带任何角色图。官方图在项目里现场下载到 `assets/refs/`，只做对照。Q 版和陪伴场景交给豆包生成。

## 环境

- DeepSeek Harness
- Python 3.9 以上
- Pillow
- 豆包桌面端。没有也能用，走 `doubao_inbox/` 的手动流程
- Chrome 或 Edge，语音输入要 localhost

## 安装

一条命令，不用先下载任何东西，装完 DSH 自动发现，不用重启。

GitHub 拿不到的时候不用改代码。把技能包 zip 的直链交给安装器，换个源就行：

```bash
DSH_YOUSHENG_URL=https://你的地址/yousheng-skill.zip sh install.sh
```

zip 和 tar.gz 都认。也可以让 AI 直接执行这一步，你说一句「用这个地址装 yousheng」就够了。

**macOS / Linux**

```bash
curl -fsSL https://cdn.jsdelivr.net/gh/yousheng776/yousheng@main/install.sh | sh
```

**Windows**（PowerShell 窗口）

```powershell
irm https://cdn.jsdelivr.net/gh/yousheng776/yousheng@main/install.ps1 | iex
```

CDN 不通时，用这条直连 GitHub、不依赖任何 CDN 的版本（macOS / Linux）：

```bash
t=$(mktemp -d) && curl -fsSL https://github.com/yousheng776/yousheng/archive/refs/heads/main.tar.gz | tar -xz -C "$t" && sh "$t/yousheng-main/install.sh"; rm -rf "$t"
```

它会做四件事：下载到 `~/.dsh/skills/yousheng`、检查 Python 版本、装 Pillow 和 numpy、告诉你下一步。重复执行就是更新到最新版。

只要求两样东西：**DeepSeek Harness 已经装好**，**Python 3.9 以上**。系统 Python 不允许直接装包时（Ubuntu 24.04、Homebrew 等），它会自动把依赖装进技能自带的 `.venv`，脚本会自己找过去，你不用管。

不想用一条命令，也可以手动放：把整个 `yousheng` 文件夹放进 `~/.dsh/skills/yousheng`（或项目里的 `<项目>/.dsh/skills/yousheng`），再 `pip install -r requirements.txt

只要 Pillow，不用 numpy。`。

豆包装不了，得你自己装并登录。Q 版和陪伴场景都要从豆包出图。

## 快速开始

对 AI 说：

> 用 yousheng 给《作品》的某角色做一个陪伴网站，输出到 ~/Documents/xxx。

也可以手动：

```bash
python3 scripts/scaffold.py \
  --name "角色名" --ip "作品名" \
  --out ~/Documents/character-site \
  --app-name "站点名" --code "编号"
```

然后按 `SKILL.md` 的七步走。

脚手架默认把示例台词清成〔待填〕。页面照样能跑，但一条都不能留着交付，`tools/check_site.py` 会数给你看。

## 两条检查

```bash
python3 tools/check_assets.py .   # 图片：对照表、尺寸、白边、占位图
python3 tools/check_site.py .     # 交付：台词填完没、场景换了没、图片能开没
```

`check_assets.py` 会生成 `assets/_contact_sheet.jpg`，每套皮肤一行，画风统不统一一眼看得出。`assets/refs/` 里放了官方立绘的话，还会拼 `assets/_compare_<皮肤>.jpg`。

## 图片从哪来

技能包只有中性占位图，没有角色图。

1. AI 搜索该角色的官方立绘和皮肤图，下载到项目的 `assets/refs/`。
2. 把官方图发给豆包，先让它描述画风，再逐套生成 Q 版。
3. 每套皮肤八种表情，至少三个动作，逐张对照官方图核对。
4. 四间陪伴场景也用豆包生成，接入时用 `painted: true` 和 `#stageFore`。

官方图只做对照，不参与运行，也不要放进公开仓库。

## 目录

```
SKILL.md              技能定义与七步流程
references/           资料查法、豆包流程、去 AI、人设、素材、代码
scripts/              scaffold、Q 版处理、对照表、场景接入、交付总检
templates/site/       站点模板（中性占位图）
```

## 依赖安装

```bash
pip install -r requirements.txt

只要 Pillow，不用 numpy。
```

## 许可

代码和文档用 MIT。角色名称、设定和官方图归原权利方。生成的角色图仅限个人使用，不要商用，不要公开传播官方素材。
