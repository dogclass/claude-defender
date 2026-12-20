#!/usr/bin/env bash
# Claude Defender — 路线 A（macOS / Linux 本机多槽位强隔离）小白一键装配脚本
# 用法：
#   bash install/local-setup.sh
#   bash install/local-setup.sh --proxies ./proxies.txt --start-port 7898
#   bash install/local-setup.sh --dry-run
set -euo pipefail

PROXIES_FILE=""
START_PORT="7898"
OUT_SCRIPT="${HOME}/.claude-defender/Script.js"
HARDEN_BROWSER="0"
SKIP_SHORTCUTS="0"
DRY_RUN="0"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --proxies)        PROXIES_FILE="${2:-}"; shift 2 ;;
    --start-port)     START_PORT="${2:-7898}"; shift 2 ;;
    --out)            OUT_SCRIPT="${2:-}"; shift 2 ;;
    --harden-browser) HARDEN_BROWSER="1"; shift ;;
    --skip-shortcuts) SKIP_SHORTCUTS="1"; shift ;;
    --dry-run)        DRY_RUN="1"; shift ;;
    -h|--help)
      sed -n '2,6p' "$0"
      exit 0
      ;;
    *) echo "[claude-defender] 未知参数：$1" >&2; exit 1 ;;
  esac
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
CLI_PATH="${REPO_ROOT}/scripts/claude-defender.mjs"

if [[ ! -f "$CLI_PATH" ]]; then
  echo "[claude-defender] 未找到核心脚本：${CLI_PATH}" >&2
  exit 1
fi

step() { printf "\n==> %s\n" "$1"; }
ok()   { printf "  [OK] %s\n" "$1"; }
warn() { printf "  [!]  %s\n" "$1"; }

echo "============================================================"
echo "  Claude Defender · 路线 A（macOS / Linux 本机一键装配）"
echo "============================================================"
[[ "$DRY_RUN" == "1" ]] && warn "当前处于 --dry-run 预演模式，不会修改系统文件。"

# 1. 检测 Node.js 18+
step "1/5 检测运行环境 (Node.js 18+)"
if ! command -v node >/dev/null 2>&1; then
  warn "未检测到 Node.js >= 18。请先安装 Node.js LTS："
  echo "    macOS: brew install node"
  echo "    Linux: curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash - && sudo apt-get install -y nodejs"
  exit 1
fi
NODE_VER="$(node -v)"
NODE_MAJOR="${NODE_VER#v}"
NODE_MAJOR="${NODE_MAJOR%%.*}"
if (( NODE_MAJOR < 18 )); then
  warn "当前 Node.js 版本为 ${NODE_VER}，需要 >= 18。"
  exit 1
fi
ok "Node.js ${NODE_VER}"

# 2. 生成 Clash 扩展脚本（如提供代理文件）
step "2/5 生成 Clash 多端口防封脚本与本地账号清单"
if [[ -n "$PROXIES_FILE" ]]; then
  if [[ ! -f "$PROXIES_FILE" ]]; then
    echo "[claude-defender] 代理文件不存在：${PROXIES_FILE}" >&2
    exit 1
  fi
  if [[ "$DRY_RUN" == "1" ]]; then
    ok "[预演] 将读取 ${PROXIES_FILE} → 生成 ${OUT_SCRIPT}（起始端口 ${START_PORT}）并保存本地清单"
  else
    mkdir -p "$(dirname "$OUT_SCRIPT")"
    node "$CLI_PATH" clash --in "$PROXIES_FILE" --out "$OUT_SCRIPT" --start-port "$START_PORT" --save-manifest
    warn "请将 ${OUT_SCRIPT} 粘贴到 Clash Verge Rev → 订阅 → 全局扩展脚本，保存并重启核心。"
  fi
else
  warn "未传入 --proxies，跳过 Clash 脚本生成（可随时运行交互向导：node scripts/claude-defender.mjs wizard）。"
fi

# 3. 加固防遥测（及可选浏览器）
step "3/5 加固 Claude 账号防遥测配置"
HARDEN_ARGS=(harden)
[[ "$HARDEN_BROWSER" == "1" ]] && HARDEN_ARGS+=(--browser)
[[ "$DRY_RUN" == "1" ]]        && HARDEN_ARGS+=(--dry-run)
node "$CLI_PATH" "${HARDEN_ARGS[@]}"

# 4. 幂等写入 Shell 快捷命令
step "4/5 配置终端快捷命令 (claude1 / claude2 / claude-web / claude-audit)"
SHELL_NAME="bash"
[[ "${SHELL:-}" == *"zsh"* ]] && SHELL_NAME="zsh"
if [[ "$SKIP_SHORTCUTS" == "1" ]]; then
  warn "已按 --skip-shortcuts 跳过快捷命令安装。"
elif [[ "$DRY_RUN" == "1" ]]; then
  echo "  [预演] 将写入 ${SHELL_NAME} 配置文件："
  node "$CLI_PATH" shell-init --shell "$SHELL_NAME"
else
  node "$CLI_PATH" shell-init --shell "$SHELL_NAME" --apply
fi

# 5. 只读安全体检
step "5/5 执行只读安全体检"
node "$CLI_PATH" audit || true

echo ""
echo "🎉 路线 A（macOS / Linux）装配流程已结束！"
echo "   常用命令：claude-audit（体检） | claude-web 2（账号2隔离Chrome） | claude2（账号2隔离CLI）"
