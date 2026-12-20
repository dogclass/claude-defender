# 路线 B：轻量化虚拟机 / Cage 隔离实战指南

当宿主机装过复杂的国产软件、旧版代理/VPN 工具难以清理干净，或同机已经反复触发过设备指纹风控时，**路线 B（轻量化虚拟机隔离）** 可以把 Claude 及其浏览器/CLI 完整关进独立的操作系统沙箱中，实现 **OS 级网络栈 + 设备指纹 + 文件系统** 的三重物理隔离。

---

## 一、虚拟化平台与客机系统选型

| 宿主机 | 推荐虚拟化引擎 | 推荐客机系统 | 说明与避坑 |
| :--- | :--- | :--- | :--- |
| **Windows** | Hyper-V（专业版内置） / VMware Workstation / VirtualBox | Ubuntu 24.04 Desktop/Server 或精简版 Windows | **注意：默认 WSL2 与宿主机共享网卡/内核网络边界，不能等同于独立虚拟机隔离**；若必须用 Linux 隔离请走独立 VM |
| **macOS (Apple Silicon)** | UTM / Parallels Desktop / Apple Virtualization / OrbStack | 轻量 Ubuntu 24.04 ARM64（CLI 主力）或 macOS 客机（需原生态桌面/浏览器） | Apple Silicon 上跑 ARM Linux 客机极省内存（2~4GB 即可流畅运行 Claude Code） |
| **Linux** | KVM / QEMU + virt-manager / Incus | Ubuntu 24.04 / Debian 12 | 原生性能损耗极低，易于配合 nftables 做严格出站隔离 |

---

## 二、创建前必做：网卡、硬件指纹与共享边界

在启动客机或安装 Claude 之前，先锁定以下隔离边界（借鉴 `Claude-Cage` 最小权限思想）：

1. **网络模式选择**：
   - **方案 B1（客机自管出口，最彻底）**：客机使用 NAT 网卡，在客机内部独立运行 Clash/Mihomo（绑定专属静态住宅 ISP）+ 客机级防火墙 Fail-Closed，宿主机不参与代理转发。
   - **方案 B2（宿主机单端口透传）**：宿主机 Clash 通过 `claude-defender.mjs clash` 为每个账号开独立端口，客机仅允许访问宿主机网关上的那 **1 个专属端口**，阻断客机所有其他公网直连流量。
2. **关闭不必要宿主机暴露**：
   - 仅按**单个项目目录**挂载代码（如共享 `~/projects/demo`），**切勿整盘挂载宿主机用户目录**（避免暴露宿主机 `~/.claude`、浏览器数据或代理日志）。
   - 敏感登录期间可关闭双向剪贴板共享；如采用 MCP 桥接操作宿主机构建/Git，每次越出客机边界的动作应保留清晰权限边界。
3. **关闭客机 IPv6**：在客机创建完成后第一时间禁用公网 IPv6（详见 [firewall-and-ipv4.md](firewall-and-ipv4.md)）。
4. **多账号克隆 VM 的必做防串号步骤（极易踩坑！）**：
   如果你用「模板镜像克隆」来建第 2、3 个账号的虚拟机，克隆后**必须重置唯一标识**，否则多台客机会共享同一个设备指纹：
   - **重新生成虚拟网卡 MAC 地址**（在虚拟化软件网络设置中点击 Regenerate MAC）。
   - **修改主机名**：`sudo hostnamectl set-hostname dev-slot-2`
   - **重置 Linux `machine-id`**：
     ```bash
     sudo truncate -s 0 /etc/machine-id
     sudo rm -f /var/lib/dbus/machine-id
     sudo dbus-uuidgen --ensure=/etc/machine-id
     sudo reboot
     ```
   - **Windows 客机**：克隆前使用 `sysprep /generalize` 重置 SID，避免多台客机共享同一系统 SID。

---

## 三、客机内标准部署顺序（Linux 客机示例）

1. **基础环境与时区/语言对齐**：
   ```bash
   # 先按该账号绑定的静态 ISP 所在地区对齐时区与英文 locale
   sudo timedatectl set-timezone America/New_York
   sudo locale-gen en_US.UTF-8
   ```
2. **安装 Node.js 18+ 与 `claude-defender.mjs`**：
   ```bash
   git clone https://github.com/dogclass/claude-defender.git
   cd claude-defender
   ```
3. **配置该客机专属静态 ISP 出口 + Fail-Closed 防火墙**（详见 [firewall-and-ipv4.md](firewall-and-ipv4.md)）。
4. **验证证据门禁（必须在登录任何账号前通过！）**：
   ```bash
   node scripts/claude-defender.mjs gate --proxy http://127.0.0.1:7898 --require-tz-match
   node scripts/claude-defender.mjs audit --ports 7898
   ```
5. **完成网页登录、OAuth 与 Claude Code 启动**：
   - 客机有桌面环境：直接用 `node scripts/claude-defender.mjs browser --slot default --strict --auto-tz` 登录。
   - 客机无桌面（纯命令行）：可临时在客机内启用轻量桌面/VNC 完成登录，或确保认证与运行全程经过同一个静态出口。
   - 确认关闭遥测：`node scripts/claude-defender.mjs harden`。

---

## 四、路线 B2：轻量化 Docker 多账号隔离舱（比传统 VM 轻 10 倍）

如果你本机已安装 **Docker Desktop / OrbStack / Docker Engine**，且主要使用 **Claude Code CLI**，可以直接采用 `install/docker/` 提供的轻量隔离容器（借鉴 `GoldCage` 一机多开思路）：

- **每个槽位独立容器**：随机主机名 + 独立命名卷（`claude_defender_slot_<N>` 挂载 `/home/claude/.claude`）+ 仅挂载当前项目目录到 `/workspace` + 内核参数禁用 IPv6（`net.ipv6.conf.all.disable_ipv6=1`）。
- **启动即过 Fail-Closed 门禁**：容器入口脚本 `entrypoint.sh` 会在交出 Shell 前自动跑 `claude-defender.mjs gate`，代理不通或地区受限直接退出，绝不裸连。

```bash
# macOS / Linux 一键启动账号 2 隔离容器
bash install/docker/docker-launch.sh --slot 2 --proxy http://host.docker.internal:7901 --project /path/to/app

# Windows PowerShell 一键启动账号 2 隔离容器
powershell -ExecutionPolicy Bypass -File install\docker\docker-launch.ps1 -Slot 2 -Proxy http://host.docker.internal:7901 -ProjectDir C:\my-app

# 或使用 docker-compose 一机多开
docker compose -f install/docker/docker-compose.yml run --rm slot-1
docker compose -f install/docker/docker-compose.yml run --rm slot-2
```

> **VM vs Docker 怎么选**：需要独立图形浏览器登录或连宿主机内核都想彻底隔开时选 **完整 VM（`install/vm-bootstrap.sh`）**；日常纯 Claude Code 多账号低内存秒启选 **Docker 隔离舱（`install/docker/`）**。

---

## 五、快照管理与安全边界

- **做一张「干净基线快照」**：在装好系统、配好防火墙与 `claude-defender`、**尚未登录任何账号前**打快照。日后新增账号或某个号废弃重建，10 秒回到绝对干净的初始状态。
- **边界提醒**：虚拟机只能隔离操作系统与网络指纹；账号注册邮箱、支付卡与使用节奏仍须遵守 [account-lifecycle-and-recovery.md](account-lifecycle-and-recovery.md) 中的合规底线。
