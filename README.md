# yousheng-new · 角色陪伴网站生成器

用角色名和作品 IP 生成一个本地运行的陪伴式角色网站。

技能包不带任何角色图。官方图在项目里现场下载到 `assets/refs/`，只做对照。Q 版和陪伴场景交给豆包生成。

## 环境

- DeepSeek Harness
- Python 3.9 以上
- Pillow
- 豆包桌面端。没有也能用，走 `doubao_inbox/` 的手动流程
- Chrome 或 Edge，语音输入要 localhost

## 安装

macOS / Linux 一条命令。只用到 `github.com` 的 https，不走 raw 也不走 CDN，国内网络能通：

```bash
t=$(mktemp -d) && curl -fsSL --max-time 240 https://codeload.github.com/3450176895-stack/yousheng/tar.gz/refs/heads/main | tar -xz -C "$t" && sh "$t/yousheng-main/install.sh"
```

Windows 在 PowerShell 里跑：

```powershell
irm https://codeload.github.com/3450176895-stack/yousheng/tar.gz/refs/heads/main -OutFile $env:TEMP\ys.tgz; tar.exe -xzf $env:TEMP\ys.tgz -C $env:TEMP; powershell -ExecutionPolicy Bypass -File "$env:TEMP\yousheng-main\install.ps1"
```

装完重启一次豆包，技能才会出现在新对话里。更新到最新版就把同一条命令再跑一次。

没 git 的时候，用技能包直链，zip 和 tar.gz 都认：

```bash
DSH_YOUSHENG_URL=https://你的地址/yousheng-skill.zip sh install.sh
```

也可以让 AI 直接跑这一步，说一句「用这个地址装 yousheng-new」就够了。

## 快速开始

对 AI 说：

> 用 yousheng-new 给《作品》的某角色做一个陪伴网站，输出到 ~/Documents/xxx。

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
4. 陪伴场景按她的生活定，几间都行，写进 `persona.scenes`。有桌椅的用 `painted: true` 配 `#stageFore` 叠前景。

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
