#!/usr/bin/env bash
# Claude Defender — 路线 B（轻量化 Linux 虚拟机 / Cage 客机）小白一键初始化脚本
# 适用：Ubuntu 22.04/24.04、Debian 12 客机（Hyper-V / VMware / VirtualBox / UTM / OrbStack / KVM）
#
# 用法：
#   sudo bash install/vm-bootstrap.sh --proxy http://192.168.122.1:7898 --tz America/New_York
#   sudo bash install/vm-bootstrap.sh --proxy http://192.168.122.1:7898 --tz America/New_York --enable-killswitch
#   sudo bash install/vm-bootstrap.sh --dry-run
set -euo pipefail

PROXY_URL="http://127.0.0.1:7898"
TARGET_TZ="America/New_York"
SLOT_NAME="default"
ENABLE_KILLSWITCH="0"
INSTALL_CLAUDE_CLI="0"
DRY_RUN="0"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --proxy)              PROXY_URL="${2:-}"; shift 2 ;;
    --tz)                 TARGET_TZ="${2:-America/New_York}"; shift 2 ;;
    --slot)               SLOT_NAME="${2:-default}"; shift 2 ;;
    --enable-killswitch)  ENABLE_KILLSWITCH="1"; shift ;;
    --install-claude)     INSTALL_CLAUDE_CLI="1"; shift ;;
    --dry-run)            DRY_RUN="1"; shift ;;
    -h|--help)
      sed -n '2,8p' "$0"
      exit 0
      ;;
    *) echo "[vm-bootstrap] 未知参数：$1" >&2; exit 1 ;;
  esac
done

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
echo "  Claude Defender · 路线 B（轻量化 Linux 虚拟机一键初始化）"
echo "============================================================"
echo "  目标用户: ${TARGET_USER} (${TARGET_HOME})"
echo "  绑定代理: ${PROXY_URL}  |  目标时区: ${TARGET_TZ}"
[[ "$DRY_RUN" == "1" ]] && warn "当前处于 --dry-run 预演模式，不会改动系统。"

if [[ "$DRY_RUN" != "1" && "${EUID:-$(id -u)}" -ne 0 ]]; then
  echo "[vm-bootstrap] 请使用 sudo 运行本脚本（或加 --dry-run 预览）。" >&2
  exit 1
fi

# 1. 基础依赖 & Node.js 20+
step "1/6 安装基础工具与 Node.js 20+"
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
  ok "基础依赖就绪"
else
  warn "非 Debian/Ubuntu 系统，跳过 apt 自动安装，请确保已安装 node>=18, curl, git, tmux。"
fi

# 2. 对齐时区与 en_US.UTF-8 语言环境
step "2/6 对齐客机时区 (${TARGET_TZ}) 与英文 Locale"
if command -v timedatectl >/dev/null 2>&1; then
  run_cmd timedatectl set-timezone "$TARGET_TZ"
fi
if command -v locale-gen >/dev/null 2>&1; then
  run_cmd locale-gen en_US.UTF-8 || true
fi
ok "时区已设为 ${TARGET_TZ}"

# 3. 禁用客机公网 IPv6（IPv4-Only + 留存一键回滚）
step "3/6 禁用客机公网 IPv6（防绕过代理直连泄露）"
SYSCTL_FILE="/etc/sysctl.d/99-claude-defender-ipv4.conf"
if [[ "$DRY_RUN" == "1" ]]; then
  echo "  [DRY-RUN] 写入 ${SYSCTL_FILE} 并执行 sysctl --system"
else
  printf "net.ipv6.conf.all.disable_ipv6 = 1\nnet.ipv6.conf.default.disable_ipv6 = 1\n" > "$SYSCTL_FILE"
  sysctl --system >/dev/null
fi
ok "IPv6 已禁用（回滚命令：sudo rm -f ${SYSCTL_FILE} && sudo sysctl -w net.ipv6.conf.all.disable_ipv6=0 net.ipv6.conf.default.disable_ipv6=0）"

# 4. 可选：启用 UFW 客机级 Fail-Closed Kill-Switch（仅放行回环与宿主机/本地代理端口）
step "4/6 客机防火墙防直连 Kill-Switch"
if [[ "$ENABLE_KILLSWITCH" == "1" ]]; then
  PROXY_NO_SCHEME="${PROXY_URL#*://}"
  PROXY_NO_AUTH="${PROXY_NO_SCHEME#*@}"
  PROXY_HOST="${PROXY_NO_AUTH%%:*}"
  PROXY_PORT="${PROXY_NO_AUTH##*:}"
  PROXY_PORT="${PROXY_PORT%%/*}"
  if [[ -z "$PROXY_HOST" || ! "$PROXY_PORT" =~ ^[0-9]+$ ]]; then
    echo "[vm-bootstrap] 无法从 --proxy 解析主机与端口：${PROXY_URL}" >&2
    exit 1
  fi
  warn "即将启用 UFW 严格出站拦截：仅放行 lo 回环与 ${PROXY_HOST}:${PROXY_PORT}（TCP）"
  run_cmd ufw default deny outgoing
  run_cmd ufw allow out on lo
  run_cmd ufw allow out to "$PROXY_HOST" port "$PROXY_PORT" proto tcp
  run_cmd ufw --force enable
  ok "UFW Kill-Switch 已启用（回滚命令：sudo ufw default allow outgoing）"
else
  warn "未传 --enable-killswitch，暂未改动客机防火墙（可在验证代理连通后补加 --enable-killswitch 开启）。"
fi

# 5. 写入槽位绑定、关闭遥测、安装快捷命令（及可选 Claude Code CLI）
step "5/6 配置 Claude Defender 槽位、防遥测与快捷命令"
if [[ "$DRY_RUN" == "1" ]]; then
  echo "  [DRY-RUN] slots set --slot ${SLOT_NAME} --proxy ${PROXY_URL} --tz ${TARGET_TZ}"
  echo "  [DRY-RUN] harden + shell-init --apply"
else
  sudo -u "$TARGET_USER" node "$CLI_PATH" slots set --slot "$SLOT_NAME" --proxy "$PROXY_URL" --tz "$TARGET_TZ"
  sudo -u "$TARGET_USER" node "$CLI_PATH" harden
  sudo -u "$TARGET_USER" node "$CLI_PATH" shell-init --shell bash --apply
  if [[ "$INSTALL_CLAUDE_CLI" == "1" ]]; then
    npm install -g @anthropic-ai/claude-code
  fi
fi

# 6. 证据门禁与体检验收
step "6/6 运行证据门禁与客机体检"
if [[ "$DRY_RUN" == "1" ]]; then
  echo "  [DRY-RUN] node ${CLI_PATH} gate --proxy ${PROXY_URL} --require-tz-match"
else
  sudo -u "$TARGET_USER" node "$CLI_PATH" gate --proxy "$PROXY_URL" --require-tz-match || warn "门禁暂未通过，请确认宿主机/本地代理 ${PROXY_URL} 已启动且允许客机访问。"
  sudo -u "$TARGET_USER" node "$CLI_PATH" audit || true
fi

echo ""
echo "🎉 路线 B（轻量化虚拟机）初始化完成！"
echo "   💡 建议：在未登录任何账号前，先在虚拟化软件里为本机打一张【干净基线快照】。"
echo "   💡 若克隆出第 2 台客机，请先在克隆机内运行：sudo bash install/vm-reset-identity.sh --hostname dev-slot-2"
