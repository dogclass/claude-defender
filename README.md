<div align="center">

<img width="1920" alt="Claude Defender — Multi-Account Isolation & Anti-Ban Shield" src="assets/banner.jpg" />

# 🛡️ Claude Defender

**把 Claude 多账号防封做进一键工具链：覆盖「本机多槽位 / 轻量化虚拟机 / 海外独立 VPS」三大模式，证据门禁 Fail-Closed，全链路零泄露。**

交互式新手向导 · 三大模式一键脚本 · 1 账号 1 静态住宅 IP · 证据门禁 Fail-Closed · DNS / WebRTC / QUIC / IPv6 / 遥测全防泄露 · 分级授权

<p>
  <a href="https://github.com/dogclass/claude-defender/stargazers"><img alt="GitHub Stars" src="https://img.shields.io/github/stars/dogclass/claude-defender?style=flat-square&logo=github&color=E8956B" /></a>
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/License-MIT-10B981?style=flat-square" /></a>
  <img alt="Node.js 18+" src="https://img.shields.io/badge/Node.js-18%2B-339933?style=flat-square&logo=nodedotjs&logoColor=white" />
  <img alt="Zero Dependencies" src="https://img.shields.io/badge/Dependencies-0-0EA5E9?style=flat-square" />
  <img alt="Agent Skill Ready" src="https://img.shields.io/badge/Agent%20Skill-Ready-8B5CF6?style=flat-square" />
  <img alt="3 Isolation Modes" src="https://img.shields.io/badge/Modes-Local%20%7C%20Docker%20%7C%20VM%20%7C%20VPS-F59E0B?style=flat-square" />
</p>

<p>
  <b>支持平台</b>&nbsp;
  <img alt="Windows" src="https://img.shields.io/badge/Windows-0078D4?style=flat-square&logo=windows&logoColor=white" />
  <img alt="macOS" src="https://img.shields.io/badge/macOS-000000?style=flat-square&logo=apple&logoColor=white" />
  <img alt="Linux" src="https://img.shields.io/badge/Linux-334155?style=flat-square&logo=linux&logoColor=white" />
  <img alt="Docker" src="https://img.shields.io/badge/Docker-2496ED?style=flat-square&logo=docker&logoColor=white" />
</p>

<p>
  <b>防护矩阵</b>&nbsp;
  <img alt="Clash Verge Rev" src="https://img.shields.io/badge/Clash%20Verge%20Rev-6C5CE7?style=flat-square" />
  <img alt="Mihomo" src="https://img.shields.io/badge/Mihomo-0F766E?style=flat-square" />
  <img alt="Fail-Closed Gate" src="https://img.shields.io/badge/Gate-Fail--Closed-16A34A?style=flat-square" />
  <img alt="IPv4 Only" src="https://img.shields.io/badge/IPv4__ONLY-Policy-16A34A?style=flat-square" />
  <img alt="Cloudflare DoH" src="https://img.shields.io/badge/DNS-Cloudflare%20DoH-F38020?style=flat-square&logo=cloudflare&logoColor=white" />
  <img alt="WebRTC Shield" src="https://img.shields.io/badge/WebRTC-No%20UDP%20Leak-0284C7?style=flat-square" />
  <img alt="Auto-TZ" src="https://img.shields.io/badge/Timezone-Auto%20Sync-0D9488?style=flat-square" />
  <img alt="Anti-Telemetry" src="https://img.shields.io/badge/Telemetry-Disabled-DC2626?style=flat-square" />
</p>

<p>
  <a href="#-30-秒选模式小白直达">30 秒选模式</a> ·
  <a href="#-三大模式一键安装指南">一键安装</a> ·
  <a href="#-为什么选-claude-defender">核心亮点</a> ·
  <a href="#-核心架构与防护拓扑">防护拓扑</a> ·
  <a href="#-不可逾越的底线">防封底线</a> ·
  <a href="#-分级授权机制">分级授权</a> ·
  <a href="#-全套脚本与-cli-命令速查">命令速查</a> ·
  <a href="#-常见问题与排障">排障手册</a>
</p>

</div>

---

**Claude Defender** 是一套面向实战的 **Claude / Claude Code 多账号防封与全链路隔离套件**，无论你是零基础新手还是重度多账号开发者，都能在几分钟内跑通完整防泄露体系：

<table>
  <tr>
    <td width="230" align="center">
      <img src="assets/mascot.jpg" alt="Claude Defender Mascot" width="210" />
    </td>
    <td>
      <ul>
        <li>🤖 <b>Agent Skill 模式</b>（<code>skills/claude-defender/</code>）：原生适配 Antigravity、Claude Code、Codex、Cursor，AI 按「四维评估 → 只读体检 → 路线选型 → 分级实施 → 证据门禁验收」全程带你落地。</li>
        <li>🧙 <b>新手交互向导 + 三大模式一键脚本</b>（<code>wizard</code> + <code>install/</code>）：不会背命令也能一步到位，覆盖 <b>本机多槽位（Win/macOS/Linux）</b>、<b>Docker / 轻量化虚拟机</b>、<b>海外独立 VPS</b>，全部支持 <code>--dry-run</code> 安全预演。</li>
        <li>⚡ <b>零依赖核心 CLI</b>（<code>scripts/claude-defender.mjs</code>）：仅依赖 Node.js 18+ 内置模块，零 <code>npm install</code>，内置体检评分与 HTML 仪表盘、Fail-Closed 门禁、Clash 防泄露脚本生成、<code>SessionStart</code> 哨兵 Hook 与可逆归档清理。</li>
      </ul>
    </td>
  </tr>
</table>

> [!IMPORTANT]
> **隐私零残留承诺**：本仓库不含任何硬编码 IP、账号凭据或个人信息。所有本地端口映射清单仅存于用户本机 `~/.claude-defender/accounts.json`（POSIX 自动设为 `0600` 权限）。

---

## 🎯 30 秒选模式（小白直达）

不确定选哪种？看下面 3 行直接对号入座：

| 你的使用场景 | 推荐模式 | 资源开销 | 隔离等级 | 小白起步命令（复制即用） |
| :--- | :--- | :---: | :---: | :--- |
| **主力电脑日常开发，跑 1~10 个账号，想直接改本机代码、切换最快** | 🅰️ **本机多槽位强隔离**（默认推荐） | 极低 | ⭐⭐⭐⭐ | `node scripts/claude-defender.mjs wizard` 或 `install/local-setup.ps1` / `.sh` |
| **本机装过很多杂软件、或同机已多次触发连坐风控，需要 OS 级物理隔离** | 🅱️ **轻量化虚拟机 / Cage 模式** | 中（2~4G 内存） | ⭐⭐⭐⭐⭐ | 客机内跑 `sudo bash install/vm-bootstrap.sh` |
| **需要 24/7 后台无人值守、手机随时远控、或想要纯海外原生环境** | 🅲 **海外独立 VPS / 远端开发机** | 本机 0 开销 | ⭐⭐⭐⭐⭐ | VPS 内跑 `sudo bash install/vps-bootstrap.sh` |

> [!TIP]
> **完全不想敲任何配置命令？** 一行安装为 Agent Skill，支持主流 AI 编码助手：
> ```bash
> # Claude Code / Antigravity / Codex / Cursor 通用标准安装
> npx skills add dogclass/claude-defender
> ```
> <details>
> <summary>📦 查看各 AI 工具免插件 / 手动加载方式（Antigravity · Claude Code · Codex · Cursor）</summary>
>
> - **Antigravity / Claude Code / Codex**：将本仓库 `skills/claude-defender/` 复制到 `~/.agents/skills/claude-defender/`（或 `~/.claude/skills/claude-defender/`）即可自动发现触发。
> - **Cursor**：将 `skills/claude-defender/SKILL.md` 与 `scripts/` 放入项目 `.cursor/skills/claude-defender/`，或直接 `@skills/claude-defender/SKILL.md` 引用。
> - **安装后直接对 AI 说**：*「用 claude-defender 体检我的电脑，并帮我按最适合的模式配好防封环境」*。
>
> </details>

---

## 🚀 三大模式一键安装指南

先克隆仓库（零依赖，仅需 **Node.js >= 18**；VM / VPS 脚本会自动帮你装好 Node.js 20+）：

```bash
git clone https://github.com/dogclass/claude-defender.git
cd claude-defender
```

### 🧙 通用最简入口：交互式新手向导（Win / macOS / Linux 通用）

```bash
node scripts/claude-defender.mjs wizard
```

向导会自动做完只读体检，让你选择 `1 / 2 / 3` 对应模式，按提示粘贴代理或选定参数即可全自动生成配置与快捷命令。

---

### 🅰️ 模式 A：本机多槽位强隔离（Windows / macOS / Linux 一键装配）

> 适用：主力开发机，**1 账号 = 1 独立本地端口 = 1 静态住宅 ISP + 1 独立 Chrome 目录 + 1 独立 `~/.claude-N`**。

#### 第 1 步：准备你的静态住宅 ISP 列表（可选）
在本地建一个临时文件 `proxies.txt`（每行一条，支持 `http://`、`socks5://`、`IP:端口:账号:密码`，**严禁提交 Git**）：
```text
http://用户名:密码@198.51.100.10:20001
http://用户名:密码@198.51.100.11:20002
socks5://用户名:密码@203.0.113.20:20003
```

#### 第 2 步：运行一键装配脚本（自动检测环境 + 生成 Clash 脚本 + 关遥测 + 装快捷命令 + 体检）

**Windows（PowerShell）：**
```powershell
# 先只读预演确认（可选）
powershell -ExecutionPolicy Bypass -File install\local-setup.ps1 -ProxiesFile .\proxies.txt -DryRun

# 正式一键装配（自动向 $PROFILE 写入 claude1 / claude2 / claude-web / claude-audit）
powershell -ExecutionPolicy Bypass -File install\local-setup.ps1 -ProxiesFile .\proxies.txt
```

**macOS / Linux（Bash / Zsh）：**
```bash
# 先只读预演确认（可选）
bash install/local-setup.sh --proxies ./proxies.txt --dry-run

# 正式一键装配（自动向 ~/.zshrc 或 ~/.bashrc 写入快捷命令）
bash install/local-setup.sh --proxies ./proxies.txt
```

#### 第 3 步：导入 Clash 并开始日常使用
1. 将生成的 `~/.claude-defender/Script.js` 粘贴到 **Clash Verge Rev → 订阅 → 右键「全局扩展脚本」**，保存并重启核心。
2. 如需加固主 Chrome / Edge 的 DoH 与 WebRTC，彻底关闭浏览器后执行一次：`node scripts/claude-defender.mjs harden --browser`。
3. 重新打开终端，直接用一键快捷命令日常切换（支持**按项目目录自动选号** + **防手滑哨兵 Hook**）：
   ```bash
   claude-audit              # 一键体检（加 --html --open 生成暗色可视化体检仪表盘！）
   claude-web 2              # 过严格门禁 + 自动对齐时区语言，打开账号 2 独立隔离 Chrome
   claude2                   # 过严格门禁 + 独立配置目录，启动账号 2 专属 Claude Code
   claude-auto               # 自动读取当前目录/父目录 .claude-slot，走到哪切到哪绝不串号
   ```
4. **推荐开启防手滑哨兵 Hook**（就算忘了敲 `claude2` 直接敲原生 `claude`，会话启动瞬间也会自动报警）：
   ```bash
   node scripts/claude-defender.mjs install-hook --apply
   ```

📖 完整架构与调度面板集成见 [architecture-routes.md](skills/claude-defender/references/architecture-routes.md)。

---

### 🅱️ 模式 B：轻量化虚拟机 / Docker 隔离舱（二选一）

> 适用：宿主机环境复杂或曾多次连坐风控，需要 **容器级或 OS 级** 彻底隔离。

#### B1 · 轻量 Docker 一机多开隔离舱（最轻，已装 Docker / OrbStack 推荐）
每容器随机主机名 + 独立配置卷 + 禁 IPv6 + 仅挂载单项目目录 + 启动强制过 Fail-Closed 门禁：

```bash
# macOS / Linux 一键启动账号 2 隔离舱（加 --dry-run 可预演）
bash install/docker/docker-launch.sh --slot 2 --proxy http://host.docker.internal:7901 --project /path/to/app

# Windows PowerShell 一键启动账号 2 隔离舱
powershell -ExecutionPolicy Bypass -File install\docker\docker-launch.ps1 -Slot 2 -Proxy http://host.docker.internal:7901 -ProjectDir C:\my-app

# 或使用 docker-compose 一机多开
docker compose -f install/docker/docker-compose.yml run --rm slot-1
docker compose -f install/docker/docker-compose.yml run --rm slot-2
```

#### B2 · 完整 Linux 虚拟机一键初始化（Hyper-V / VMware / UTM / KVM）

```bash
# 先预演确认将执行的全部系统操作（不修改系统）
sudo bash install/vm-bootstrap.sh --proxy http://192.168.122.1:7898 --tz America/New_York --enable-killswitch --dry-run

# 正式一键初始化：
# 自动装 Node 20 + tmux + 对齐时区/locale + 禁 IPv6 + 可选 UFW 仅放行宿主机单端口 + 绑定槽位 + 跑门禁验收
sudo bash install/vm-bootstrap.sh --proxy http://192.168.122.1:7898 --tz America/New_York --enable-killswitch --install-claude
```

> 💡 **强烈建议**：脚本跑完、**尚未登录任何账号前**，立刻在虚拟化软件里打一张「干净基线快照」，后续秒级恢复。

#### 2. 多账号克隆 VM 必跑：一键防撞指纹重置

从模板克隆出第 2、3 台虚拟机后，直接用脚本一键重置 `machine-id`、SSH Host Keys、主机名，并自动归档可能残留的旧 `.claude*` 目录：

```bash
sudo bash install/vm-reset-identity.sh --hostname dev-slot-2
```
随后在虚拟化软件网卡设置中点击「**重新生成 MAC 地址**」并重启即可绑定全新静态 ISP。

📖 详细虚拟化选型、宿主机目录最小挂载与 MCP 边界见 [vm-isolation-guide.md](skills/claude-defender/references/vm-isolation-guide.md)。

---

### 🅲 模式 C：海外独立 VPS / 远端开发机（Ubuntu / Debian 一键部署）

> 适用：需要 24/7 后台无人值守、VS Code / Cursor Remote-SSH 远端开发、或 Tailscale 手机随时接管。

#### 1. 在 VPS 内一键装配（支持原生住宅 VPS / 云主机外挂 ISP 双模式）

```bash
# 情况 1：原生双 ISP / 静态住宅 VPS（直出即干净 IP）
sudo bash install/vps-bootstrap.sh --mode native --enable-ufw --install-claude

# 情况 2：常规云主机（AWS/DO/Hetzner 等）+ 外挂静态住宅 ISP
sudo bash install/vps-bootstrap.sh --mode isp --proxy http://127.0.0.1:7898 --enable-ufw --install-claude
```

脚本会自动帮你搞定小白最容易踩的 6 个坑：
1. 🔍 实测 VPS 出口 IP 质量与所在时区（自动对齐 `timedatectl`）。
2. 💾 物理内存 `< 4GB` 时自动补建 **4GB Swap**，彻底防止 Claude Code + 项目构建触发 OOM 导致 SSH 失联。
3. 🚫 写入 `sysctl` 禁用公网 IPv6（附一键回滚命令）。
4. 🧱 自动安装 Node.js 20+、`tmux`、`git`、可选 `@anthropic-ai/claude-code`。
5. 🔒 安全启用 UFW 入站拦截（先放行当前 SSH 端口，绝不断连）。
6. 🔑 输出可直接粘贴到本机 `~/.ssh/config` 的心跳保活配置，配合 **VS Code Remote-SSH + `tmux`** 断网续跑。

#### 2. 极简彩蛋：只有海外 VPS、不想装 Clash？一键 SSH 隧道模式

```bash
# 在本地一键拉起 SOCKS5 动态隧道并自动绑定到 default 槽位，直接配合 gate / browser / run 使用
node scripts/claude-defender.mjs tunnel --host ubuntu@<你的VPS地址> --port 7898 --slot default --save-manifest
```

📖 完整选型、4 核 8G Windows RDP 方案与 Tailscale 移动端远控见 [vps-remote-guide.md](skills/claude-defender/references/vps-remote-guide.md)。

---

## ✨ 为什么选 Claude Defender

| 常见风控痛点 | 传统做法的隐患 | 🛡️ Claude Defender 的工程解法 |
| :--- | :--- | :--- |
| 🔄 **多账号共用同一代理端口** | 在 7897 全局口轮换登录多个账号，直接关联串号 | **1 账号 = 1 独立本地端口 = 1 静态住宅 ISP**，自动避开保留端口 |
| 💥 **代理挂了静默直连** | 代理断开后 CLI/浏览器直接回落本机网络，瞬间暴露真实 IP | **证据门禁 Fail-Closed (`gate` / `--strict`)**：未拿齐 5 项实测证据直接拦截拒绝启动 |
| 🌏 **中国运营商 / 香港节点 DNS 泄露** | `respect-rules` 缺失或漏配 `chrome.cloudflare-dns.com` | Clash `respect-rules: true` + `DOMAIN-SUFFIX,cloudflare-dns.com` + Chrome Secure DoH + `--host-resolver-rules` |
| 📡 **机场节点抖动导致 `ECONNRESET`** | 单节点超时断连或切节点换了出口 IP | 前置中转自动 `fallback` 故障转移 + `keep-alive: 15s` + 封堵 UDP 443 (QUIC)，**中转切换但外层 ISP 永不变** |
| 🌐 **Chrome 多开代理参数被吞** | 共用用户目录时 `--proxy-server` 被已开进程忽略 | 强制独立 `--user-data-dir` + 禁非代理 WebRTC UDP + 自动按出口国家同步语言与 `TZ` |
| 🧬 **多机克隆 VM / 复制目录串号** | 拷贝 `.claude.json` 撞 `userID`，或克隆 VM 撞 `machine-id`/MAC | `audit` 自动扫重复 `userID`；`vm-reset-identity.sh` 一键重置客机唯一标识；`cleanup` 可逆归档废弃槽位 |
| 🧱 **公网 IPv6 / 子进程绕过代理** | 运营商下发 IPv6 或子进程无视代理变量静默直连 | Clash 尾部 `IP-CIDR6,::/0,REJECT` + `killswitch-plan` 三平台禁 IPv6 与防火墙防直连（均附一键回滚） |

---

## 🧩 核心架构与防护拓扑

```mermaid
flowchart LR
    subgraph Local["本机多账号强隔离 / VM / VPS（Claude Defender）"]
        A1["👤 账号 default<br/>~/.claude + 隔离 Chrome"]
        A2["👤 账号 2<br/>~/.claude-2 + 隔离 Chrome"]
        A3["👤 账号 3<br/>~/.claude-3 + 隔离 Chrome"]
        A4["👤 账号 N<br/>~/.claude-N + 隔离 Chrome"]
    end

    subgraph Gate["🚧 证据门禁 Fail-Closed"]
        G["TCP 可达 · 真实出口 IP<br/>非受限区 · 0 撞 IP · 0 公网 IPv6"]
    end

    subgraph Clash["⚙️ Clash Verge Rev / Mihomo（独立端口 + IPv4-Only + 防泄露规则）"]
        P1["127.0.0.1:7898 → 静态住宅 ISP #1"]
        P2["127.0.0.1:7901 → 静态住宅 ISP #2"]
        P3["127.0.0.1:7902 → 静态住宅 ISP #3"]
        P4["127.0.0.1:7903 → 静态住宅 ISP #N"]
        FB["🔄 AI前置-自动故障转移 (fallback)<br/>机场波动自动切 · 外层 ISP 永不变"]
    end

    A1 & A2 & A3 & A4 --> G
    G -->|全部通过| P1 & P2 & P3 & P4
    G -.->|任一项失败| X["⛔ 直接拦截拒绝启动<br/>绝不回落本机网络"]
    P1 & P2 & P3 & P4 --> FB --> Target["☁️ Anthropic / Claude.ai<br/>干净独立住宅 IP + 同区 CF PoP"]
```

覆盖完整四端链路：**浏览器网页登录 → CLI OAuth 回调（自动豁免 `NO_PROXY=localhost,127.0.0.1,::1`）→ Claude Code / Codex 运行 → 后台额度刷新**。

---

## 🚨 不可逾越的底线

> [!WARNING]
> 技术隔离能防住网络/指纹/DNS 泄露，但救不了账号与支付源头踩雷。请务必远离：
> - ❌ **成品号 / 拼车共享号 / 第三方代充 / 代过 KYC**（黑卡拒付和批量注册指纹是头号封号源）
> - ❌ **多账号共用同一张信用卡**或使用一次性临时接码邮箱
> - ❌ **多账号场景下混用 Claude Desktop 桌面端**（单实例共享出口与环境，极易串号）
> - ❌ **直接复制 `.claude.json` 来新建槽位**（会复制设备 `userID` 造成同机关联）
> - ❌ **在登录浏览器里保留免费 VPN 扩展 / 代理切换插件**

完整订阅渠道对比、新号前 7 天冷启动节奏、封号申诉要点与废弃槽位痕迹清理见 [account-lifecycle-and-recovery.md](skills/claude-defender/references/account-lifecycle-and-recovery.md)。

---

## 🔐 分级授权机制

配合 AI Agent 使用本 Skill 时，所有操作严格遵守三层权限边界，绝不静默改动你的系统网络或浏览器：

| 级别 | 操作范围 | 权限策略 | 代表命令 |
| :---: | :--- | :--- | :--- |
| 🟢 **Tier 0** | 只读体检、规则生成与实测取证（零副作用） | 直接执行，输出客观证据 | `audit --json`、`probe`、`gate`、`killswitch-plan`、`--dry-run` |
| 🟡 **Tier 1** | 可逆本地配置（自动 `.bak-*` 备份或移入 `archive/`） | 说明改动清单后执行 | `clash`、`slots set`、`shell-init --apply`、`harden`、`cleanup --apply`、`browser` |
| 🔴 **Tier 2** | 系统级 / 全局网络 / 正在运行的程序变更 | **必须由你明确确认**后执行 | 修改系统时区、关闭主 Chrome/Edge 加固 DoH、重载 Clash 核心、禁用 IPv6 / 启用防火墙 Kill-Switch |

---

## 🛠️ 全套脚本与 CLI 命令速查

### 一键装配脚本（`install/`）

| 脚本 | 适用模式与平台 | 主要功能 | 预演模式 |
| :--- | :--- | :--- | :---: |
| [install/local-setup.ps1](install/local-setup.ps1) | 🅰️ 路线 A · Windows | 测环境 → 生成 Clash 脚本 → 关遥测 → 装 PowerShell 快捷命令 → 体检 | `-DryRun` |
| [install/local-setup.sh](install/local-setup.sh) | 🅰️ 路线 A · macOS / Linux | 测环境 → 生成 Clash 脚本 → 关遥测 → 装 Bash/Zsh 快捷命令 → 体检 | `--dry-run` |
| [install/docker/](install/docker/docker-compose.yml) | 🅱️ 路线 B1 · Docker 隔离舱 | 随机主机名 + 独立卷 + 禁 IPv6 + Fail-Closed 入口门禁，一机多开（含 `.ps1`/`.sh` 启动器） | `--dry-run` |
| [install/vm-bootstrap.sh](install/vm-bootstrap.sh) | 🅱️ 路线 B2 · Linux 客机 | 装 Node/tmux → 对齐时区 → 禁 IPv6 → 可选 UFW Kill-Switch → 绑槽位 → 门禁验收 | `--dry-run` |
| [install/vm-reset-identity.sh](install/vm-reset-identity.sh) | 🅱️ 路线 B2 · 克隆 VM | 重置 `machine-id` / SSH Host Keys / 主机名 + 归档残留 `.claude*` 防撞指纹 | `--dry-run` |
| [install/vps-bootstrap.sh](install/vps-bootstrap.sh) | 🅲 路线 C · 海外 VPS | 测出口 IP → 自动补 4G Swap 防 OOM → 禁 IPv6 → 对齐时区 → 安全 UFW → 生成 SSH 保活 | `--dry-run` |

### 核心 CLI 子命令（`node scripts/claude-defender.mjs <子命令>`）

| 子命令 | 核心参数 | 作用 |
| :--- | :--- | :--- |
| `wizard` | （交互式无参数） | 新手一键向导：自动体检 + 引导配置 路线 A / 路线 B / 路线 C |
| `audit` | `[--ports ...] [--json] [--html [file]] [--open]` | 本机全项体检 + **生成高颜值暗色单文件 HTML 体检仪表盘** |
| `probe` | `--proxy <url1,url2> [--json]` | 经代理实测真实出口 IP、国家、时区、Cloudflare PoP 与跨端口撞 IP 检测 |
| `gate` | `--proxy <url> [--peers <urls>] [--require-tz-match] [--json]` | 证据门禁闸门：通过返回退出码 `0`，失败/证据不足返回 `1`，撞 IP 返回 `2` |
| `clash` | `--in <file> --out <Script.js> [--start-port 7898] [--save-manifest]` | 生成 Clash Verge Rev / Mihomo 防封全局扩展脚本（含 `IP-CIDR6,::/0,REJECT`）并保存槽位清单 |
| `slots` | `list \| set --slot <名> --proxy <url> [--tz <IANA>] \| remove --slot <名>` | 管理本机 `~/.claude-defender/accounts.json` 账号端口清单 |
| `shell-init` | `[--shell pwsh\|bash\|zsh] [--slots ...] [--apply]` | 幂等写入 `claude1..N` / `claude-auto` / `claude-web` / `claude-audit` / `claude-gate` 快捷命令 |
| `harden` | `[--accounts ...] [--browser] [--dry-run]` | 一键关闭 Claude CLI 遥测（自动备份），可选加固 Chrome/Edge 全部 Profile 的 DoH 与 WebRTC |
| `install-hook` | `[--accounts ...] [--dry-run \| --apply]` | 向 `~/.claude*/settings.json` 安装原生 `SessionStart` 防泄露哨兵 Hook（防手滑裸连/串号） |
| `tunnel` | `--host user@vps [--port 7898] [--slot default] [--save-manifest]` | 无 Clash 极简 SSH 动态 SOCKS5 隧道，直连海外 VPS 并自动绑定槽位 |
| `browser` | `[--slot <名>] [--proxy <url>] [--strict] [--auto-tz] [--url <地址>]` | 启动独立 `--user-data-dir` 隔离 Chrome（自动识别目录 `.claude-slot`） |
| `run` | `[--slot <名>] [--proxy <url>] [--tool claude\|codex] [--strict] [--auto-tz]` | Fail-Closed 启动隔离 Claude Code / Codex（自动识别目录 `.claude-slot`） |
| `cleanup` | `--slot <名> [--dry-run \| --apply] [--allow-default]` | 废弃/被封槽位安全清理（默认只读预演，归档至 `~/.claude-defender/archive/`，100% 可逆） |
| `killswitch-plan` | `[--os win\|mac\|linux] [--proxy-port 7898] [--json]` | 只读生成适配三平台的「禁用公网 IPv6 + 防火墙防直连 Kill-Switch + 一键回滚」命令清单 |

<details>
<summary>👀 点击展开：实测体检输出示例（采用 RFC 5737 文档占位 IP）</summary>

```text
=== 体检结论：PASS（安全分 100/100 | 阻断项 0 | 警告项 0）===

[1] 系统时区 / 语言 / 公网 IPv6
  时区: America/New_York  |  语言: en-US
  公网 IPv6: ✅ 无泄露

[2] Claude 账号目录隔离 & 防遥测
  [default] 登录态=有  userID=723b645e  关遥测=✅  自定义接口=否
  [2]       登录态=有  userID=790d5217  关遥测=✅  自定义接口=否
  [3]       登录态=有  userID=279b57e3  关遥测=✅  自定义接口=否

[3] 浏览器安全 DNS (DoH) & WebRTC
  Chrome: DoH=✅ secure  WebRTC=✅ 全部 5 个配置已加固
  Edge:   DoH=✅ secure  WebRTC=✅ 全部 1 个配置已加固

[4] 独立代理出口 IP & 时区实测
  ✅ [7898] 127.0.0.1:7898 → US · 198.51.100.10 · TZ:America/New_York · CF:IAD (420ms)
  ✅ [7901] 127.0.0.1:7901 → US · 198.51.100.11 · TZ:America/New_York · CF:EWR (385ms)
  ✅ [7902] 127.0.0.1:7902 → US · 203.0.113.20  · TZ:America/New_York · CF:EWR (390ms)
```

</details>

---

## ❓ 常见问题与排障

<details>
<summary><b>1. 登录报 <code>Couldn't verify your browser</code> 或人机验证无限转圈？</b></summary>

- 确认使用 `claude-web <槽位>`（即 `browser --slot <名> --strict`）打开独立目录的 Chrome，而非复用已有浏览器进程。
- 确认 `challenges.cloudflare.com`、`fpjs.io`、`cloudflare-dns.com` 与 `claude.ai` 同走一个静态出口。
- 如使用 Edge，请关闭「增强 Web 安全性」并卸载免费 VPN / 代理切换类扩展。

</details>

<details>
<summary><b>2. DNS 泄露检测出现中国运营商（China Mobile/Telecom）或香港 Cloudflare（HKG）？</b></summary>

- 根因通常是 Clash 缺少 `respect-rules: true`，或规则只写了精确 `DOMAIN,cloudflare-dns.com` 而漏掉了 `chrome.cloudflare-dns.com`。
- 使用 `clash` 子命令重新生成 `Script.js`，并访问 `https://chrome.cloudflare-dns.com/cdn-cgi/trace` 验证 `loc` 与 `colo` 均落在出口 IP 所在区域。

</details>

<details>
<summary><b>3. 为什么运行 <code>harden --browser</code> 时提示跳过 Chrome / Edge？</b></summary>

- 浏览器运行时会持续把内存中的 `Local State` / `Preferences` 写回磁盘，直接修改会被覆盖。请彻底退出浏览器（含托盘后台进程）后再执行。

</details>

<details>
<summary><b>4. 某个账号不小心被封了，怎么清理才不连坐其他健康账号？</b></summary>

- 运行 `node scripts/claude-defender.mjs cleanup --slot <被封槽位> --dry-run` 预演，确认后加 `--apply` 安全归档该槽位（不影响其他槽位）。
- 同步清理系统凭据管理器（Windows 凭据管理器 / macOS Keychain）中对应条目并更换全新静态 ISP；若同机连续 2 次以上无故封号，建议直接升级到 **模式 B（VM）** 或 **模式 C（海外 VPS）**。

</details>

更多排障细节与全套深度指南见 `skills/claude-defender/references/` 目录。

---

## 📂 仓库结构

```text
claude-defender/
├── assets/
│   ├── banner.jpg                            # 16:9 中文高传播主封面壁纸
│   ├── banner-en.jpg                         # 16:9 英文暗色极简封面备选
│   └── mascot.jpg                            # 1:1 守护者动漫拟人吉祥物
├── install/                                  # 三大模式小白一键装配脚本
│   ├── local-setup.ps1                       # 路线 A · Windows 一键装配
│   ├── local-setup.sh                        # 路线 A · macOS / Linux 一键装配
│   ├── docker/                               # 路线 B1 · Docker 轻量一机多开隔离舱
│   │   ├── Dockerfile
│   │   ├── entrypoint.sh
│   │   ├── docker-compose.yml
│   │   ├── docker-launch.ps1
│   │   └── docker-launch.sh
│   ├── vm-bootstrap.sh                       # 路线 B2 · 轻量化 Linux 虚拟机一键初始化
│   ├── vm-reset-identity.sh                  # 路线 B2 · 克隆 VM 防撞指纹一键重置
│   └── vps-bootstrap.sh                      # 路线 C · 海外独立 VPS 一键装配
├── scripts/
│   ├── claude-defender.mjs                   # 跨平台核心 CLI（零依赖，Node 18+）
│   └── claude-defender.test.mjs              # 内置 node:test 自动化测试套件
├── skills/
│   └── claude-defender/
│       ├── SKILL.md                          # Agent Skill 主指令（四阶段工作流 + 分级授权）
│       ├── scripts/
│       │   └── claude-defender.mjs           # 与根目录字节一致的 Skill 内置脚本
│       └── references/
│           ├── architecture-routes.md        # 路线 A：本机多槽位架构与终端快捷配置
│           ├── vm-isolation-guide.md         # 路线 B：轻量化虚拟机 / Cage 隔离实战
│           ├── vps-remote-guide.md           # 路线 C：海外独立 VPS 与远端开发机指南
│           ├── firewall-and-ipv4.md          # 全机 IPv4-Only 与三平台防火墙 Kill-Switch
│           ├── account-lifecycle-and-recovery.md # 订阅渠道、冷启动、申诉与痕迹清理
│           └── redlines-and-checklist.md     # 防封底线、验收矩阵与高频排障手册
├── README.md
└── LICENSE
```

---

## 🧪 运行自动化测试

```bash
node --test scripts/claude-defender.test.mjs
```

---

## 🙏 致谢与参考

本项目在多账号长期实战基础上，吸收并致敬以下优秀社区项目的防护理念：

- **[Claude-Guardian](https://github.com/Claude-Guardian/Claude-Guardian)** — 四维交互式评估、分级授权机制、账号/支付底线与多路线架构决策思想。
- **[Claude-Cage](https://github.com/Lee-xeo/Claude-Cage)** — 证据门禁 Fail-Closed、代理 IP 自动同步时区/语言及全链路隔离理念。
- **[GoldCage](https://github.com/jidouqie/goldcage)** — Docker 轻量隔离舱一机多开与每容器独立身份理念。
- **[claude-swap](https://github.com/realiti4/claude-swap)** & **[cprof](https://github.com/dcotelo/cprof)** — 多账号流畅切换与按项目目录自动绑定槽位思路。
- **[Claude-Shield](https://github.com/CACEB001/Claude-Shield)** / **[CLAUDE-SHIELD](https://github.com/newtv-ai/CLAUDE-SHIELD)** / **[Claude-anti-ban](https://github.com/Fishason/Claude-anti-ban)** / **[Claudeasy](https://github.com/Pluviobyte/claudeasy)** — 会话防泄露哨兵、可视化体检面板、无 Clash SSH 隧道与 24h 风控观察期实践。
- **[Loop（回环）](https://github.com/dogclass/loop)** — 多账号独立端口绑定与防串号工程实践。

---

## 📄 免责声明与开源协议

- 本项目仅用于提升个人合法订阅账号的网络稳定性、隐私安全与本地多环境隔离体验，请自觉遵守相关服务条款。
- 基于 [MIT License](LICENSE) 开源。欢迎提交 Issue / PR，如果对你有用欢迎点一个 ⭐ Star！
