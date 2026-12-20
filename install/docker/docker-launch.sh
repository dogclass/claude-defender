#!/usr/bin/env bash
# Claude Defender — Docker 隔离舱小白一键启动脚本（macOS / Linux）
# 用法：
#   bash install/docker/docker-launch.sh --slot 2 --proxy http://host.docker.internal:7901 --project /path/to/app
#   bash install/docker/docker-launch.sh --slot 2 --proxy http://host.docker.internal:7901 --dry-run
set -euo pipefail

SLOT="default"
PROXY="http://host.docker.internal:7898"
TZ_NAME="America/New_York"
PROJECT_DIR="$(pwd)"
DRY_RUN="0"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --slot)    SLOT="${2:-default}"; shift 2 ;;
    --proxy)   PROXY="${2:-}"; shift 2 ;;
    --tz)      TZ_NAME="${2:-America/New_York}"; shift 2 ;;
    --project) PROJECT_DIR="${2:-$(pwd)}"; shift 2 ;;
    --dry-run) DRY_RUN="1"; shift ;;
    -h|--help) sed -n '2,5p' "$0"; exit 0 ;;
    *) echo "[docker-launch] 未知参数：$1" >&2; exit 1 ;;
  esac
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
IMAGE_NAME="claude-defender-cell:latest"
VOL_NAME="claude_defender_slot_${SLOT}"
RAND_HOST="dev-cell-${SLOT}-$(printf '%04x' $((RANDOM % 65536)))"

if [[ "$DRY_RUN" == "1" ]]; then
  echo "[DRY-RUN] docker build -t ${IMAGE_NAME} -f ${SCRIPT_DIR}/Dockerfile ${REPO_ROOT}"
  echo "[DRY-RUN] docker run --rm -it --hostname ${RAND_HOST} --add-host=host.docker.internal:host-gateway --sysctl net.ipv6.conf.all.disable_ipv6=1 -e CLAUDE_SLOT=${SLOT} -e TZ=${TZ_NAME} -e HTTP_PROXY=${PROXY} -e HTTPS_PROXY=${PROXY} -v ${VOL_NAME}:/home/claude/.claude -v ${PROJECT_DIR}:/workspace ${IMAGE_NAME}"
  exit 0
fi

command -v docker >/dev/null 2>&1 || { echo "[docker-launch] 未检测到 Docker，请先安装 Docker Desktop / OrbStack / Docker Engine。" >&2; exit 1; }
docker image inspect "$IMAGE_NAME" >/dev/null 2>&1 || docker build -t "$IMAGE_NAME" -f "${SCRIPT_DIR}/Dockerfile" "$REPO_ROOT"

exec docker run --rm -it \
  --hostname "$RAND_HOST" \
  --add-host=host.docker.internal:host-gateway \
  --sysctl net.ipv6.conf.all.disable_ipv6=1 \
  --sysctl net.ipv6.conf.default.disable_ipv6=1 \
  -e "CLAUDE_SLOT=${SLOT}" \
  -e "TZ=${TZ_NAME}" \
  -e "HTTP_PROXY=${PROXY}" \
  -e "HTTPS_PROXY=${PROXY}" \
  -e "ALL_PROXY=${PROXY}" \
  -v "${VOL_NAME}:/home/claude/.claude" \
  -v "${PROJECT_DIR}:/workspace" \
  "$IMAGE_NAME"
