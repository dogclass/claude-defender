#Requires -Version 5.1
<#
.SYNOPSIS
  Claude Defender — Docker 隔离舱小白一键启动脚本（Windows）
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File install\docker\docker-launch.ps1 -Slot 2 -Proxy http://host.docker.internal:7901 -ProjectDir C:\my-app
  powershell -ExecutionPolicy Bypass -File install\docker\docker-launch.ps1 -Slot 2 -DryRun
#>
[CmdletBinding()]
param(
  [string]$Slot = "default",
  [string]$Proxy = "http://host.docker.internal:7898",
  [string]$Tz = "America/New_York",
  [string]$ProjectDir = (Get-Location).Path,
  [switch]$DryRun
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$DockerDir = $PSScriptRoot
$RepoRoot  = Split-Path -Parent (Split-Path -Parent $DockerDir)
$ImageName = "claude-defender-cell:latest"
$VolName   = "claude_defender_slot_$Slot"
$RandHost  = "dev-cell-$Slot-$(Get-Random -Minimum 1000 -Maximum 9999)"

$runArgs = @(
  'run', '--rm', '-it',
  '--hostname', $RandHost,
  '--add-host=host.docker.internal:host-gateway',
  '--sysctl', 'net.ipv6.conf.all.disable_ipv6=1',
  '--sysctl', 'net.ipv6.conf.default.disable_ipv6=1',
  '-e', "CLAUDE_SLOT=$Slot",
  '-e', "TZ=$Tz",
  '-e', "HTTP_PROXY=$Proxy",
  '-e', "HTTPS_PROXY=$Proxy",
  '-e', "ALL_PROXY=$Proxy",
  '-v', "${VolName}:/home/claude/.claude",
  '-v', "${ProjectDir}:/workspace",
  $ImageName
)

if ($DryRun) {
  Write-Host "[DRY-RUN] docker build -t $ImageName -f $DockerDir\Dockerfile $RepoRoot" -ForegroundColor Cyan
  Write-Host "[DRY-RUN] docker $($runArgs -join ' ')" -ForegroundColor Cyan
  exit 0
}

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  throw "未检测到 Docker，请先安装 Docker Desktop。"
}

$imgCheck = & docker image inspect $ImageName 2>$null
if ($LASTEXITCODE -ne 0) {
  Write-Host "==> 首次构建 Claude Defender 轻量隔离镜像..." -ForegroundColor Cyan
  & docker build -t $ImageName -f (Join-Path $DockerDir 'Dockerfile') $RepoRoot
  if ($LASTEXITCODE -ne 0) { throw "Docker 镜像构建失败" }
}

& docker @runArgs
