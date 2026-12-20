#Requires -Version 5.1
<#
.SYNOPSIS
  Claude Defender — 路线 A（Windows 本机多槽位强隔离）小白一键装配脚本
.DESCRIPTION
  1. 检测 Node.js 18+、Chrome 与 Clash Verge Rev 环境
  2. 可选读取 proxies.txt 生成 Clash 全局扩展脚本 (Script.js) 并保存本地端口清单
  3. 自动加固所有 ~/.claude* 防遥测（写前自动 .bak-* 备份）
  4. 自动向 PowerShell $PROFILE 幂等写入 claude1 / claude2 / claude-web / claude-audit 快捷命令
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File install\local-setup.ps1
  powershell -ExecutionPolicy Bypass -File install\local-setup.ps1 -ProxiesFile .\proxies.txt -StartPort 7898
  powershell -ExecutionPolicy Bypass -File install\local-setup.ps1 -DryRun
#>
[CmdletBinding()]
param(
  [string]$ProxiesFile = "",
  [int]$StartPort = 7898,
  [string]$OutScript = "",
  [switch]$HardenBrowser,
  [switch]$SkipShortcuts,
  [switch]$DryRun
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Write-Step([string]$msg) { Write-Host "`n==> $msg" -ForegroundColor Cyan }
function Write-Ok([string]$msg)   { Write-Host "  [OK] $msg" -ForegroundColor Green }
function Write-Warn([string]$msg) { Write-Host "  [!]  $msg" -ForegroundColor Yellow }

$RepoRoot = Split-Path -Parent $PSScriptRoot
$CliPath  = Join-Path $RepoRoot 'scripts\claude-defender.mjs'
if (-not (Test-Path $CliPath)) {
  throw "未找到核心脚本：$CliPath"
}

Write-Host "============================================================" -ForegroundColor DarkCyan
Write-Host "  Claude Defender · 路线 A（Windows 本机多槽位一键装配）" -ForegroundColor White
Write-Host "============================================================" -ForegroundColor DarkCyan
if ($DryRun) { Write-Warn "当前处于 -DryRun 预演模式，不会修改系统文件。" }

# 1. 检测 Node.js 18+
Write-Step "1/5 检测运行环境 (Node.js 18+ / Chrome / Clash Verge Rev)"
$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCmd) {
  Write-Warn "未检测到 Node.js。请先在终端执行一键安装："
  Write-Host "    winget install OpenJS.NodeJS.LTS" -ForegroundColor Yellow
  exit 1
}
$nodeVerRaw = (& node -v).Trim()
$nodeMajor  = [int](($nodeVerRaw -replace '^v','').Split('.')[0])
if ($nodeMajor -lt 18) {
  Write-Warn "检测到 Node.js $nodeVerRaw，需要 Node.js >= 18。请升级后重试。"
  exit 1
}
Write-Ok "Node.js $nodeVerRaw"

$chromePaths = @(
  "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
  "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
  "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
)
$chromeFound = $chromePaths | Where-Object { Test-Path $_ } | Select-Object -First 1
if ($chromeFound) { Write-Ok "Chrome: $chromeFound" }
else { Write-Warn "未检测到 Google Chrome（隔离网页登录需要 Chrome，建议安装）" }

$clashDir = Join-Path $env:APPDATA 'io.github.clash-verge-rev.clash-verge-rev\profiles'
if (Test-Path $clashDir) { Write-Ok "检测到 Clash Verge Rev 配置目录：$clashDir" }
else { Write-Warn "未检测到 Clash Verge Rev 默认配置目录（如使用其他 Mihomo 客户端可手动导入 Script.js）" }

# 2. 生成 Clash 全局扩展脚本 + 本地端口清单（若提供了 proxies.txt）
Write-Step "2/5 生成 Clash 多端口防封脚本与本地账号清单"
if (-not $OutScript) {
  $OutScript = Join-Path $HOME '.claude-defender\Script.js'
}
if ($ProxiesFile) {
  if (-not (Test-Path $ProxiesFile)) { throw "指定的代理文件不存在：$ProxiesFile" }
  if ($DryRun) {
    Write-Ok "[预演] 将读取 $ProxiesFile → 生成 $OutScript（起始端口 $StartPort）并写入 ~/.claude-defender/accounts.json"
  } else {
    $outParent = Split-Path -Parent $OutScript
    if ($outParent -and -not (Test-Path $outParent)) { New-Item -ItemType Directory -Force -Path $outParent | Out-Null }
    & node $CliPath clash --in $ProxiesFile --out $OutScript --start-port $StartPort --save-manifest
    Write-Warn "下一步请将 $OutScript 粘贴到 Clash Verge Rev → 订阅 → 右键「全局扩展脚本」，保存并重启核心。"
  }
} else {
  Write-Warn "未传入 -ProxiesFile，跳过 Clash 脚本生成（也可直接运行交互向导：node scripts\claude-defender.mjs wizard）。"
}

# 3. 防遥测（及可选浏览器 DoH/WebRTC）加固
Write-Step "3/5 加固 Claude 账号防遥测配置"
$hardenArgs = @($CliPath, 'harden')
if ($HardenBrowser) { $hardenArgs += '--browser' }
if ($DryRun)        { $hardenArgs += '--dry-run' }
& node @hardenArgs

# 4. 幂等写入 PowerShell 快捷命令
Write-Step "4/5 配置终端快捷命令 (claude1 / claude2 / claude-web / claude-audit)"
if ($SkipShortcuts) {
  Write-Warn "已按 -SkipShortcuts 跳过快捷命令安装。"
} elseif ($DryRun) {
  Write-Host "  [预演] 将向 PowerShell `$PROFILE 写入如下片段：" -ForegroundColor DarkGray
  & node $CliPath shell-init --shell pwsh
} else {
  & node $CliPath shell-init --shell pwsh --apply
}

# 5. 执行只读体检
Write-Step "5/5 执行只读安全体检"
& node $CliPath audit

Write-Host "`n🎉 路线 A（Windows 本机多槽位）装配流程已结束！" -ForegroundColor Green
Write-Host "   常用命令：claude-audit（体检） | claude-web 2（账号2隔离Chrome） | claude2（账号2隔离CLI）" -ForegroundColor Cyan
