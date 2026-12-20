#!/usr/bin/env bash
# Claude Defender Docker 容器 Fail-Closed 启动门禁
set -euo pipefail

SLOT_NAME="${CLAUDE_SLOT:-default}"
PROXY_URL="${HTTPS_PROXY:-${HTTP_PROXY:-}}"

echo "============================================================"
echo "  🛡️ Claude Defender Docker 隔离舱 | 槽位: ${SLOT_NAME}"
echo "  主机名: $(hostname) | 时区: ${TZ:-UTC}"
echo "============================================================"

if [[ -z "$PROXY_URL" ]]; then
  echo "[FAIL-CLOSED] 未设置 HTTP_PROXY / HTTPS_PROXY，已拒绝放行以防直连泄露！" >&2
  exit 1
fi

export HTTP_PROXY="$PROXY_URL" HTTPS_PROXY="$PROXY_URL" ALL_PROXY="$PROXY_URL"
export http_proxy="$PROXY_URL" https_proxy="$PROXY_URL" all_proxy="$PROXY_URL"
export NO_PROXY="localhost,127.0.0.1,::1"
export no_proxy="localhost,127.0.0.1,::1"
export DISABLE_TELEMETRY=1
export DISABLE_ERROR_REPORTING=1
export DISABLE_BUG_COMMAND=1

# 自动加固容器内 ~/.claude 遥测设置
mkdir -p "${HOME}/.claude"
node /opt/claude-defender/claude-defender.mjs harden >/dev/null 2>&1 || true

# 启动前强制过证据门禁（可通过 SKIP_GATE=1 跳过仅用于离线调试）
if [[ "${SKIP_GATE:-0}" != "1" ]]; then
  echo "==> 执行 Fail-Closed 出口门禁校验..."
  node /opt/claude-defender/claude-defender.mjs gate --proxy "$PROXY_URL"
fi

echo "✅ 门禁通过！输入 claude 即可在完全隔离容器中运行。"
exec "$@"
