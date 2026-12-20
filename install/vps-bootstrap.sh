#!/usr/bin/env bash
# Claude Defender — 路线 C（海外独立 Ubuntu/Debian VPS 远端开发机）小白一键装配脚本
# 支持两种出口模式：
#   --mode native                     原生双 ISP / 静态住宅 VPS（直出即干净 IP）
#   --mode isp --proxy <url>          常规云主机 + 外挂静态住宅 ISP（走 Fail-Closed 隔离端口）
#
# 用法：
#   sudo bash install/vps-bootstrap.sh --mode native --enable-ufw
#   sudo bash install/vps-bootstrap.sh --mode isp --proxy http://127.0.0.1:7898 --enable-ufw
#   sudo bash install/vps-bootstrap.sh --dry-run
set -euo pipefail

MODE="native"
PROXY_URL=""
TARGET_TZ=""
SWAP_GB="4"
SSH_PORT="22"
ENABLE_UFW="0"
INSTALL_CLAUDE_CLI="0"
DRY_RUN="0"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --mode)           MODE="${2:-native}"; shift 2 ;;
    --proxy)          PROXY_URL="${2:-}"; shift 2 ;;
    --tz)             TARGET_TZ="${2:-}"; shift 2 ;;
    --swap-gb)        SWAP_GB="${2:-4}"; shift 2 ;;
    --ssh-port)       SSH_PORT="${2:-22}"; shift 2 ;;
    --enable-ufw)     ENABLE_UFW="1"; shift ;;
    --install-claude) INSTALL_CLAUDE_CLI="1"; shift ;;
    --dry-run)        DRY_RUN="1"; shift ;;
    -h|--help)
      sed -n '2,10p' "$0"
      exit 0
      ;;
    *) echo "[vps-bootstrap] 未知参数：$1" >&2; exit 1 ;;
  esac
done

if [[ "$MODE" != "native" && "$MODE" != "isp" ]]; then
  echo "[vps-bootstrap] --mode 仅支持 native 或 isp" >&2
  exit 1
fi
if [[ "$MODE" == "isp" && -z "$PROXY_URL" ]]; then
  echo "[vps-bootstrap] --mode isp 必须同时指定 --proxy <url>（例 http://127.0.0.1:7898）" >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
CLI_PATH="${REPO_ROOT}/scripts/claude-defender.mjs"
TARGET_USER="${SUDO_USER:-${USER:-$(id -un)}}"
TARGET_HOME="$(eval echo "~${TARGET_USER}")"

run_cmd() {
  if [[ "$DRY_RUN" == "1" ]]; then
    echo "  [DRY-RUN] $*"
  else
    "$@"
  fi
}

step() { printf "\n==> %s\n" "$1"; }
ok()   { printf "  [OK] %s\n" "$1"; }
warn() { printf "  [!]  %s\n" "$1"; }

echo "============================================================"
echo "  Claude Defender · 路线 C（海外独立 VPS 远端开发机一键装配）"
echo "============================================================"
echo "  出口模式: ${MODE}  |  目标用户: ${TARGET_USER}  |  SSH端口: ${SSH_PORT}"
[[ -n "$PROXY_URL" ]] && echo "  外挂代理: ${PROXY_URL}"
[[ "$DRY_RUN" == "1" ]] && warn "当前处于 --dry-run 预演模式，不会改动系统。"

if [[ "$DRY_RUN" != "1" && "${EUID:-$(id -u)}" -ne 0 ]]; then
  echo "[vps-bootstrap] 请使用 sudo 运行本脚本（或加 --dry-run 预览）。" >&2
  exit 1
fi

# 1. 实测当前出口 IP 质量与自动识别出口时区
step "1/7 实测 VPS 出口 IP 质量与地区"
DETECTED_TZ=""
if command -v curl >/dev/null 2>&1; then
  CURL_EXTRA=()
  [[ "$MODE" == "isp" && -n "$PROXY_URL" ]] && CURL_EXTRA=(-x "$PROXY_URL")
  IP_JSON="$(curl -4 -fsS --max-time 8 "${CURL_EXTRA[@]}" https://ipinfo.io/json 2>/dev/null || true)"
  if [[ -n "$IP_JSON" ]]; then
    IP_ADDR="$(printf '%s' "$IP_JSON" | sed -n 's/.*"ip"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -n1)"
    IP_CC="$(printf '%s' "$IP_JSON" | sed -n 's/.*"country"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -n1)"
    IP_ORG="$(printf '%s' "$IP_JSON" | sed -n 's/.*"org"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -n1)"
    DETECTED_TZ="$(printf '%s' "$IP_JSON" | sed -n 's/.*"timezone"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -n1)"
    ok "实测出口: ${IP_CC:-??} · ${IP_ADDR:-?} · TZ:${DETECTED_TZ:-?} · ${IP_ORG:-?}"
  else
    warn "未能即时获取 ipinfo.io（若为 ISP 模式且代理尚未启动属正常现象）"
  fi
fi

# 2. 低配防 OOM 失联：自动检查内存并补充 Swap
step "2/7 检查内存并配置防 OOM 失联 Swap（目标 ${SWAP_GB}GB）"
MEM_MB="$(awk '/MemTotal/ {printf "%d", $2/1024}' /proc/meminfo 2>/dev/null || echo 4096)"
SWAP_MB="$(awk '/SwapTotal/ {printf "%d", $2/1024}' /proc/meminfo 2>/dev/null || echo 0)"
echo "  当前物理内存: ${MEM_MB}MB  |  已有 Swap: ${SWAP_MB}MB"
if (( MEM_MB < 4096 && SWAP_MB < 1024 )) && [[ ! -f /swapfile ]]; then
  if [[ "$DRY_RUN" == "1" ]]; then
    echo "  [DRY-RUN] 创建 ${SWAP_GB}G /swapfile 并写入 /etc/fstab"
  else
    fallocate -l "${SWAP_GB}G" /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=$((SWAP_GB * 1024)) status=none
    chmod 600 /swapfile
    mkswap /swapfile >/dev/null
    swapon /swapfile
    grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
    ok "已启用 ${SWAP_GB}GB /swapfile（防 Claude Code + 构建触发 OOM 导致 SSH 失联）"
  fi
else
  ok "内存或 Swap 已充足，跳过创建"
fi

# 3. 安装基础工具与 Node.js 20+
step "3/7 安装基础研发套件与 Node.js 20+"
if command -v apt-get >/dev/null 2>&1; then
  run_cmd apt-get update -y
  run_cmd apt-get install -y curl git ca-certificates tmux ufw locales
  if ! command -v node >/dev/null 2>&1 || (( $(node -v | sed 's/^v//' | cut -d. -f1) < 18 )); then
    if [[ "$DRY_RUN" == "1" ]]; then
      echo "  [DRY-RUN] 安装 NodeSource Node.js 20.x"
    else
      curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
      apt-get install -y nodejs
    fi
  fi
  ok "Node.js / tmux / git / ufw 就绪"
else
  warn "非 Debian/Ubuntu 系统，请手动确保已安装 node>=18, git, curl, tmux。"
fi

# 4. 禁用公网 IPv6 + 对齐出口时区
step "4/7 启用 IPv4-Only（禁用公网 IPv6）并对齐时区"
SYSCTL_FILE="/etc/sysctl.d/99-claude-defender-ipv4.conf"
if [[ "$DRY_RUN" == "1" ]]; then
  echo "  [DRY-RUN] 写入 ${SYSCTL_FILE} 并执行 sysctl --system"
else
  printf "net.ipv6.conf.all.disable_ipv6 = 1\nnet.ipv6.conf.default.disable_ipv6 = 1\n" > "$SYSCTL_FILE"
  sysctl --system >/dev/null
fi
FINAL_TZ="${TARGET_TZ:-${DETECTED_TZ:-America/New_York}}"
if command -v timedatectl >/dev/null 2>&1; then
  run_cmd timedatectl set-timezone "$FINAL_TZ"
fi
ok "已禁用 IPv6 并将时区对齐为 ${FINAL_TZ}"

# 5. 安全 UFW 入站防火墙（先放行当前 SSH 端口，绝不断连！）
step "5/7 配置 VPS 安全入站防火墙"
if [[ "$ENABLE_UFW" == "1" ]]; then
  run_cmd ufw default deny incoming
  run_cmd ufw default allow outgoing
  run_cmd ufw allow "${SSH_PORT}/tcp"
  run_cmd ufw --force enable
  ok "UFW 已启用：默认拒绝入站，已放行 SSH 端口 ${SSH_PORT}/tcp"
else
  warn "未传 --enable-ufw，暂未修改 UFW（如需一键锁紧入站，请加 --enable-ufw --ssh-port ${SSH_PORT}）。"
fi

# 6. 配置 Claude Defender 槽位、防遥测与可选 Claude Code CLI
step "6/7 配置防遥测、快捷命令与 Claude Code CLI"
if [[ "$DRY_RUN" == "1" ]]; then
  echo "  [DRY-RUN] harden + (可选) slots set + shell-init --apply"
else
  if [[ "$MODE" == "isp" && -n "$PROXY_URL" ]]; then
    sudo -u "$TARGET_USER" node "$CLI_PATH" slots set --slot default --proxy "$PROXY_URL" --tz "$FINAL_TZ"
    sudo -u "$TARGET_USER" node "$CLI_PATH" shell-init --shell bash --apply
  fi
  sudo -u "$TARGET_USER" node "$CLI_PATH" harden
  if [[ "$INSTALL_CLAUDE_CLI" == "1" ]]; then
    npm install -g @anthropic-ai/claude-code
  fi
fi

# 7. 运行体检并输出本地 ~/.ssh/config 保活片段
step "7/7 运行 VPS 体检并生成本地 SSH 保活配置"
if [[ "$DRY_RUN" != "1" ]]; then
  sudo -u "$TARGET_USER" node "$CLI_PATH" audit || true
fi

echo ""
echo "🎉 路线 C（海外独立 VPS）装配完成！"
echo "👉 推荐将以下片段加入你本地电脑的 ~/.ssh/config（配合 VS Code Remote-SSH + tmux 永不断连）："
echo ""
cat <<EOF
Host claude-vps
  HostName <你的VPS公网IP或Tailscale地址>
  User ${TARGET_USER}
  Port ${SSH_PORT}
  ServerAliveInterval 30
  ServerAliveCountMax 4
EOF
echo ""
echo "👉 登录后建议运行：tmux new -s claude  （断网重连后执行 tmux attach -t claude 即可续跑）"
