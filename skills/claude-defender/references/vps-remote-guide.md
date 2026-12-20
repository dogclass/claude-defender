# 路线 C：海外独立 VPS 与远端开发机实战指南

**路线 C** 的核心理念是 **「环境天然一致（Environment Consistency）」**：将网页登录、OAuth 回调、Claude Code 运行、代码编译与后台长任务全部留在同一台海外服务器上，从源头消除跨境链路抖动、宿主机国内 DNS 泄露与本地多代理冲突。

---

## 一、VPS 选型与两种出口架构

| 架构类型 | 适用前提 | 优势 | 注意事项 |
| :--- | :--- | :--- | :--- |
| **架构 C1：原生静态住宅 / 双 ISP VPS** | 直接租用美/日/欧原生住宅或双 ISP 线路 VPS | 无需再挂二级代理，整机出口即干净住宅 IP，延迟低、配置最简 | 购买后仍须实测 IP 质量（ASN、欺诈分、是否被 Cloudflare 弹盾） |
| **架构 C2：常规大厂 VPS + 静态住宅 ISP 出口** | 已有 AWS / DigitalOcean / Hetzner / Vultr 等稳定云主机 | 机器性能强、稳定性高；用 `claude-defender.mjs` 将 Claude 流量锁到外挂静态住宅 ISP | 切勿直接用高风险机房 IP 裸连注册或高频登录 |

### 买完机器第一步：核验 IP 质量

在 VPS 上直接验证出口 IP 的地理位置、ASN、时区与 Cloudflare PoP：

```bash
curl -4 -s https://ipinfo.io/json
curl -4 -s https://chrome.cloudflare-dns.com/cdn-cgi/trace
```

**合格标准**：
- `country` 属于 Claude 支持地区（如 `US / GB / CA / JP / SG / DE`），不在受限名单（`CN/HK/MO/RU/BY/IR/KP/CU/SY`）。
- 架构 C1 中 `org` 应为常见本土宽带/ISP（非高 abuse 机房段）；若为普通机房段，建议按 **架构 C2** 外挂静态住宅 ISP。
- `colo`（Cloudflare 机房）应与 VPS 所在地区一致。

---

## 二、操作系统选型与连接方式

### 1. Ubuntu 24.04 LTS（主力推荐，适合 Claude Code 开发者）
- **配置建议**：至少 `2 核 4GB 内存`；若为 `1~2GB` 低配小鸡，**必须先配置 Swap** 防 OOM 失联（见下文）。
- **连接方式**：
  - 日常开发：**VS Code / Cursor Remote-SSH** 直连工程目录，体验几乎等同本机。
  - 断线保活：所有 Claude Code 会话放在 **`tmux`** 中运行，SSH 断网重连后直接 `tmux attach` 续跑。
  - 移动端远程操控：安装 **Tailscale** 组私网，手机端用 Termius（或自建 Web 终端）随时查看/下发任务。
  - 完成首次网页 OAuth 登录：可临时用轻量桌面（XFCE + TigerVNC/noVNC，仅监听 `127.0.0.1` 并通过 SSH 端口转发访问）在 VPS 自己的 Chrome 里完成登录，**严禁把 VNC 直接暴露在公网**！

### 2. Windows Server / Windows 远程桌面（适合重度网页 + 图形界面用户）
- **配置建议**：推荐 `4 核 8GB 内存` 以上（Windows + Chrome + Claude Code 内存占用较高）。
- **连接方式**：官方 RDP 远程桌面（建议经 Tailscale / WireGuard 内网连接，不要裸露 3389 到公网）。
- **操作流程**：与路线 A 完全一致，直接在远程 Windows 内运行 `claude-defender.mjs` 进行加固与多槽位隔离。

---

## 三、服务器保活与防 OOM 失联（低配 VPS 必做）

Claude Code + Node.js + 项目构建在 2GB 内存的 VPS 上容易触发 Linux OOM Killer，导致 SSH 假死或会话中断。部署前先配置好内存预算与保活：

```bash
# 1. 添加 4GB Swap（如当前无 Swap）
sudo fallocate -l 4G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab

# 2. 对齐系统时区为出口 IP 所在时区（例：美东）
sudo timedatectl set-timezone America/New_York

# 3. 禁用公网 IPv6（确保 IPv4-Only）
# 详见 firewall-and-ipv4.md
```

本地 `~/.ssh/config` 建议加上心跳保活，防止跨境 SSH 空闲断连：

```sshconfig
Host claude-vps
  HostName <你的VPS地址>
  User ubuntu
  IdentityFile ~/.ssh/id_ed25519
  ServerAliveInterval 30
  ServerAliveCountMax 4
```

---

## 四、在 VPS 上部署 `claude-defender`（支持多账号）

```bash
# 1. 拉取工具（零依赖，仅需 Node.js 18+）
git clone https://github.com/dogclass/claude-defender.git
cd claude-defender

# 2. 加固所有 ~/.claude* 目录防遥测
node scripts/claude-defender.mjs harden

# 3a. 若为单号原生住宅 VPS（架构 C1），先跑只读体检确认 0 IPv6、时区一致
node scripts/claude-defender.mjs audit

# 3b. 若为机房 VPS 外挂多条静态 ISP（架构 C2），按账号绑定独立本地端口并走门禁启动
node scripts/claude-defender.mjs slots set --slot default --proxy http://127.0.0.1:7898
node scripts/claude-defender.mjs slots set --slot 2 --proxy http://127.0.0.1:7901
node scripts/claude-defender.mjs run --slot 2 --strict --auto-tz --tool claude
```

---

## 五、VPS 安全与防火墙基本盘

1. **关闭密码登录，仅留 SSH 公钥认证**（`/etc/ssh/sshd_config`：`PasswordAuthentication no`）。
2. **最小化入站端口**（UFW 仅放行 SSH 或 Tailscale `tailscale0` 接口）：
   ```bash
   sudo ufw default deny incoming
   sudo ufw default allow outgoing
   sudo ufw allow 22/tcp
   sudo ufw enable
   ```
3. **所有本地代理与临时桌面服务仅绑定 `127.0.0.1`**，绝不监听 `0.0.0.0`。

---

## 六、进阶用法：将干净海外 VPS 作为自建静态前置/出口

如果你更习惯在本机开发（路线 A），但希望拥有完全独占、不与他人共享的海外节点，也可以把这台干净的海外 VPS 部署为私有加密隧道出口，本机 Clash Verge Rev 通过前置线路连接该 VPS，再配合 `claude-defender.mjs` 的独立端口绑定与门禁校验使用。
