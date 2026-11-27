# yousheng-new 技能安装器（Windows / PowerShell）
#
# 任意电脑一条命令（PowerShell 窗口里粘贴回车）：
#   git clone --depth 1 https://github.com/3450176895-stack/yousheng.git $env:TEMP\ys; powershell -ExecutionPolicy Bypass -File "$env:TEMP\ys\install.ps1"
#
# 也可以换源，zip 和 tar.gz 都认：
#   $env:DSH_YOUSHENG_URL='https://你的地址/yousheng-skill.zip'; .\install.ps1
#
# 已经在仓库目录里时也可以直接跑：powershell -ExecutionPolicy Bypass -File .\install.ps1
#
# 要求：DeepSeek Harness 已安装，Python 3.9 以上。其余全自动。

$ErrorActionPreference = 'Stop'

$Repo   = '3450176895-stack/yousheng'
$Branch = 'main'
$Name   = 'yousheng-new'
function Get-SkillsDir {
    if ($env:DSH_HOME) { return (Join-Path $env:DSH_HOME 'skills') }
    $cands = @(
        (Join-Path $env:LOCALAPPDATA 'Doubao\Default\.doubao\agent_mode\workspace\.skills'),
        (Join-Path $env:APPDATA 'Doubao\Default\.doubao\agent_mode\workspace\.skills'),
        (Join-Path $env:USERPROFILE '.doubao\agent_mode\workspace\.skills'),
        (Join-Path $env:USERPROFILE '.dsh\skills')
    )
    foreach ($c in $cands) { if ($c -and (Test-Path $c)) { return $c } }
    return (Join-Path $env:USERPROFILE '.dsh\skills')
}
$skillsDir = Get-SkillsDir
$dest   = Join-Path $skillsDir $Name

function Say($m) { Write-Host $m }
function Die($m) { Write-Host ''; Write-Host "[失败] $m" -ForegroundColor Red; exit 1 }

$tmp = $null
try {
    # ---- 1. 找源码 ----
    $src = $null
    if ($PSScriptRoot -and (Test-Path (Join-Path $PSScriptRoot 'SKILL.md'))) {
        $src = $PSScriptRoot
        Say "使用本地目录：$src"
    }
    else {
        $tmp = Join-Path ([System.IO.Path]::GetTempPath()) ("yousheng-" + [guid]::NewGuid().ToString('N'))
        New-Item -ItemType Directory -Path $tmp -Force | Out-Null
        $srcUrl = if ($env:DSH_YOUSHENG_URL) { $env:DSH_YOUSHENG_URL } else { "https://github.com/$Repo/archive/refs/heads/$Branch.tar.gz" }
        Say "正在下载 yousheng-new ..."
        if ($srcUrl -match '\.zip$') {
            $zip = Join-Path $tmp 'src.zip'
            try { Invoke-WebRequest -Uri $srcUrl -OutFile $zip -UseBasicParsing -TimeoutSec 180 }
            catch { Die "下载失败：$($_.Exception.Message)。检查网络后重试。" }
            try { Expand-Archive -Path $zip -DestinationPath $tmp -Force }
            catch { Die "解压失败：$($_.Exception.Message)" }
        }
        else {
            $tgz = Join-Path $tmp 'src.tar.gz'
            try { Invoke-WebRequest -Uri $srcUrl -OutFile $tgz -UseBasicParsing -TimeoutSec 180 }
            catch { Die "下载失败：$($_.Exception.Message)。检查网络后重试。" }
            if (-not (Get-Command tar.exe -ErrorAction SilentlyContinue)) { Die '系统缺少 tar.exe（Windows 10 1803 以上自带）。' }
            & tar.exe -xzf $tgz -C $tmp
            if ($LASTEXITCODE -ne 0) { Die '解压失败。' }
        }
        $cand = Join-Path $tmp "$Name-$Branch"
        $hit = $null
        if (Test-Path (Join-Path $cand 'SKILL.md')) { $src = $cand }
        else {
            $hit = Get-ChildItem $tmp -Recurse -Filter 'SKILL.md' -File -ErrorAction SilentlyContinue | Select-Object -First 1
            if ($hit) { $src = $hit.DirectoryName }
        }
    }
    if (-not $src) { Die '源码不完整，找不到 SKILL.md。' }

    # ---- 2. 装进 DSH 技能目录 ----
    if (-not (Test-Path $skillsDir)) { New-Item -ItemType Directory -Path $skillsDir -Force | Out-Null }

    if ((Resolve-Path $src).Path -eq (Resolve-Path $dest -ErrorAction SilentlyContinue).Path) {
        Say "已在 $dest，跳过复制。"
    }
    else {
        if (Test-Path $dest) {
            Say '发现旧版本，正在替换 ...'
            Remove-Item $dest -Recurse -Force
        }
        Copy-Item $src $dest -Recurse -Force
        Say "已安装到 $dest"
    }

    # ---- 3. Python 依赖 ----
    $py = $null
    foreach ($cand in @('python', 'python3', 'py')) {
        if (-not (Get-Command $cand -ErrorAction SilentlyContinue)) { continue }
        $args = if ($cand -eq 'py') { @('-3', '-c', 'import sys; sys.exit(0 if sys.version_info >= (3,9) else 1)') }
                else { @('-c', 'import sys; sys.exit(0 if sys.version_info >= (3,9) else 1)') }
        & $cand @args 2>$null
        if ($LASTEXITCODE -eq 0) { $py = $cand; break }
    }

    if (-not $py) {
        Say ''
        Say '没找到 Python 3.9 以上。站点本身能打开，但 Q 版抠图和场景接入用不了。'
        Say '装好 Python 3 之后再跑一次这条命令即可。'
        exit 0
    }

    $pyArgs = if ($py -eq 'py') { @('-3') } else { @() }
    & $py @pyArgs -c 'import PIL' 2>$null
    $hasDeps = ($LASTEXITCODE -eq 0)

    if ($hasDeps) {
        Say 'Pillow 已就绪。'
    }
    else {
        Say '正在安装 Pillow ...'
        $req = Join-Path $dest 'requirements.txt'
        & $py @pyArgs -m pip install -q -r $req 2>$null
        if ($LASTEXITCODE -eq 0) {
            Say '依赖已装好。'
        }
        else {
            $venv = Join-Path $dest '.venv'
            & $py @pyArgs -m venv $venv 2>$null
            if ($LASTEXITCODE -eq 0) {
                & (Join-Path $venv 'Scripts\python.exe') -m pip install -q -r $req 2>$null
            }
            if ($LASTEXITCODE -eq 0) {
                Say "系统 Python 不让直接装，已装进技能自带的 $venv（脚本会自动使用它）。"
            }
            else {
                Say ''
                Say '依赖没装上。请手动在 PowerShell 里执行：'
                Say "  $py -m pip install pillow"
                exit 0
            }
        }
    }

    # ---- 4. 收尾 ----
    Say ''
    Say '安装完成。'
    Say ''
    Say '  1. DSH 会自动发现这个技能，不用重启。'
    Say '  2. 在 DSH 里说：用 yousheng-new 给《作品》的某角色做一个陪伴站，输出到 C:\Users\<你>\Documents\xxx'
    Say '  3. 出 Q 版和陪伴场景要用豆包桌面端，这个没法自动装，需要你自己登录豆包。'
    Say ''
    Say '更新到最新版：再跑一次这条命令即可。'
}
finally {
    if ($tmp -and (Test-Path $tmp)) { Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue }
}
