#!/usr/bin/env bash
# Claude Defender — 路线 B（多账号克隆虚拟机防撞指纹）一键重置脚本
# 用途：克隆出第 2、3 台 Linux 客机后，重置 machine-id、SSH Host Keys、主机名，并归档可能复制过来的旧账号目录
#
# 用法：
#   sudo bash install/vm-reset-identity.sh --hostname dev-slot-2 --dry-run
#   sudo bash install/vm-reset-identity.sh --hostname dev-slot-2
set -euo pipefail

NEW_HOSTNAME=""
DRY_RUN="0"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --hostname) NEW_HOSTNAME="${2:-}"; shift 2 ;;
    --dry-run)  DRY_RUN="1"; shift ;;
    -h|--help)
      sed -n '2,6p' "$0"
      exit 0
      ;;
    *) echo "[vm-reset-identity] 未知参数：$1" >&2; exit 1 ;;
  esac
done

TARGET_USER="${SUDO_USER:-${USER:-$(id -un)}}"
TARGET_HOME="$(eval echo "~${TARGET_USER}")"

run_cmd() {
  if [[ "$DRY_RUN" == "1" ]]; then
    echo "  [DRY-RUN] $*"
  else
    "$@"
  fi
}

echo "============================================================"
echo "  Claude Defender · 克隆虚拟机唯一标识一键重置（防撞指纹）"
echo "============================================================"
[[ "$DRY_RUN" == "1" ]] && echo "  [!] 当前处于 --dry-run 预演模式，不会改动系统。"

if [[ "$DRY_RUN" != "1" && "${EUID:-$(id -u)}" -ne 0 ]]; then
  echo "[vm-reset-identity] 请使用 sudo 运行本脚本（或加 --dry-run 预览）。" >&2
  exit 1
fi

# 1. 重置 /etc/machine-id 与 D-Bus machine-id
echo "==> 1/4 重置系统 machine-id"
if [[ "$DRY_RUN" == "1" ]]; then
  echo "  [DRY-RUN] truncate -s 0 /etc/machine-id && rm -f /var/lib/dbus/machine-id && systemd-machine-id-setup"
else
  truncate -s 0 /etc/machine-id
  rm -f /var/lib/dbus/machine-id
  if command -v systemd-machine-id-setup >/dev/null 2>&1; then
    systemd-machine-id-setup
  elif command -v dbus-uuidgen >/dev/null 2>&1; then
    dbus-uuidgen --ensure=/etc/machine-id
  fi
  ln -sf /etc/machine-id /var/lib/dbus/machine-id
  echo "  [OK] 新 machine-id: $(cat /etc/machine-id)"
fi

# 2. 可选修改主机名
echo "==> 2/4 设置独立主机名"
if [[ -n "$NEW_HOSTNAME" ]]; then
  if [[ ! "$NEW_HOSTNAME" =~ ^[a-zA-Z0-9][a-zA-Z0-9-]{0,62}$ ]]; then
    echo "[vm-reset-identity] 主机名格式无效：${NEW_HOSTNAME}" >&2
    exit 1
  fi
  if command -v hostnamectl >/dev/null 2>&1; then
    run_cmd hostnamectl set-hostname "$NEW_HOSTNAME"
  else
    run_cmd hostname "$NEW_HOSTNAME"
  fi
  echo "  [OK] 主机名已设为：${NEW_HOSTNAME}"
else
  echo "  [!] 未传 --hostname，保持当前主机名（多机建议传入如 --hostname dev-slot-2）"
fi

# 3. 重建 SSH 主机密钥（避免克隆机共享相同 SSH 指纹）
echo "==> 3/4 重新生成 SSH Host Keys"
if [[ -d /etc/ssh ]]; then
  if [[ "$DRY_RUN" == "1" ]]; then
    echo "  [DRY-RUN] rm -f /etc/ssh/ssh_host_* && ssh-keygen -A"
  else
    rm -f /etc/ssh/ssh_host_*
    ssh-keygen -A >/dev/null 2>&1 || true
    echo "  [OK] SSH Host Keys 已重新生成"
  fi
fi

# 4. 归档可能从母镜像带过来的旧 .claude* 目录（防 userID 串号）
echo "==> 4/4 检查并安全归档母镜像可能残留的 ~/.claude* 配置"
STAMP="$(date +%Y%m%d-%H%M%S)"
ARCHIVE_DIR="${TARGET_HOME}/.claude-defender/archive/vm-clone-${STAMP}"
FOUND=0
for p in "${TARGET_HOME}/.claude" "${TARGET_HOME}/.claude.json" "${TARGET_HOME}"/.claude-*; do
  [[ -e "$p" ]] || continue
  [[ "$p" == *"/.claude-defender"* ]] && continue
  FOUND=1
  if [[ "$DRY_RUN" == "1" ]]; then
    echo "  [DRY-RUN] 归档移动 ${p} → ${ARCHIVE_DIR}/"
  else
    mkdir -p "$ARCHIVE_DIR"
    mv "$p" "$ARCHIVE_DIR/"
    echo "  [OK] 已归档：${p}"
  fi
done
[[ "$FOUND" == "0" ]] && echo "  [OK] 未发现残留的旧 Claude 配置目录，非常干净！"

echo ""
echo "🎉 客机标识重置完成！请务必继续完成以下两步："
echo "   1. 在宿主机虚拟化软件（Hyper-V / VMware / UTM / VirtualBox）网络设置中点击【重新生成 MAC 地址】；"
echo "   2. 重启本虚拟机（sudo reboot），然后为其绑定全新独立的静态住宅 ISP 出口。"
