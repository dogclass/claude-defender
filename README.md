<div align="center">

<img width="1920" alt="Claude Defender — Multi-Account Isolation & Anti-Ban Shield" src="assets/banner.jpg" />

# 🛡️ Claude Defender

**把 Claude 多账号防封做进工具链：1 账号 = 1 独立静态住宅 IP，证据门禁 Fail-Closed，全链路零泄露。**

多账号独立槽位 · 证据门禁 Fail-Closed · Clash Verge Rev 链式代理 · 防 DNS / WebRTC / QUIC / IPv6 / 遥测泄露 · 自动时区语言对齐 · 分级授权

<p>
  <a href="https://github.com/dogclass/claude-defender/stargazers"><img alt="GitHub Stars" src="https://img.shields.io/github/stars/dogclass/claude-defender?style=flat-square&logo=github&color=E8956B" /></a>
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/License-MIT-10B981?style=flat-square" /></a>
  <img alt="Node.js 18+" src="https://img.shields.io/badge/Node.js-18%2B-339933?style=flat-square&logo=nodedotjs&logoColor=white" />
  <img alt="Zero Dependencies" src="https://img.shields.io/badge/Dependencies-0-0EA5E9?style=flat-square" />
  <img alt="Agent Skill Ready" src="https://img.shields.io/badge/Agent%20Skill-Ready-8B5CF6?style=flat-square" />
</p>

<p>
  <b>支持平台</b>&nbsp;
  <img alt="Windows" src="https://img.shields.io/badge/Windows-0078D4?style=flat-square&logo=windows&logoColor=white" />
  <img alt="macOS" src="https://img.shields.io/badge/macOS-000000?style=flat-square&logo=apple&logoColor=white" />
  <img alt="Linux" src="https://img.shields.io/badge/Linux-334155?style=flat-square&logo=linux&logoColor=white" />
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
  <a href="#-为什么选-claude-defender">核心亮点</a> ·
  <a href="#-核心架构与防护拓扑">防护拓扑</a> ·
  <a href="#-不可逾越的底线">防封底线</a> ·
  <a href="#-分级授权机制">分级授权</a> ·
  <a href="#-快速开始5-分钟落地">快速开始</a> ·
  <a href="#-三大隔离路线选型">路线选型</a> ·
  <a href="#-cli-命令速查">命令速查</a> ·
  <a href="#-常见问题与排障">排障手册</a>
</p>

</div>

---

**Claude Defender** 是一套实战打磨的 **Claude / Claude Code 多账号防封与全链路隔离工具箱**，同时提供两种形态：

- 🤖 **标准 Agent Skill**（`skills/claude-defender/`）：原生兼容 Antigravity、Claude Code、Codex、Cursor 等 AI 助手，按「四维评估 → 只读体检 → 路线选型 → 分级实施 → 证据验收」全自动陪你配好环境。
- ⚡ **零依赖跨平台 CLI**（`scripts/claude-defender.mjs`）：仅依赖 Node.js 18+ 内置模块，无需 `npm install`，覆盖 Windows / macOS / Linux，可独立执行或嵌入任何脚本与启动器。

> [!IMPORTANT]
> **隐私零残留承诺**：本仓库不含任何硬编码 IP、账号凭据或个人信息。所有本地端口映射清单仅存于用户本机 `~/.claude-defender/accounts.json`（POSIX 自动设为 `0600` 权限）。

---

## ✨ 为什么选 Claude Defender

| 常见风控痛点 | 传统做法的隐患 | 🛡️ Claude Defender 的工程解法 |
| :--- | :--- | :--- |
| 🔄 **多账号共用同一代理端口** | 在 7897 全局口轮换登录多个 Claude 账号，直接关联串号 | **1 账号 = 1 独立本地端口 = 1 静态住宅 ISP**，自动跳过 Clash 保留端口 |
| 💥 **代理挂了静默直连** | 代理意外断开后 CLI/浏览器直接回落本机网络，瞬间暴露真实 IP | **证据门禁 Fail-Closed (`gate` / `--strict`)**：未拿齐 5 项实测证据直接拦截拒绝启动 |
| 🌏 **中国运营商 / 香港节点 DNS 泄露** | `respect-rules` 缺失或漏配 `chrome.cloudflare-dns.com` 导致 DNS 落回国内/HKG | Clash `respect-rules: true` + `DOMAIN-SUFFIX,cloudflare-dns.com` + Chrome Secure DoH + `--host-resolver-rules` |
| 📡 **机场节点抖动导致 `ECONNRESET`** | 单节点超时断连或切节点换了出口 IP | 前置中转自动 `fallback` 故障转移 + `keep-alive: 15s` + 封堵 UDP 443 (QUIC)，**中转切换但外层 ISP 永不变** |
| 🌐 **Chrome 多开代理参数被吞** | 共用用户目录时 `--proxy-server` 被已开进程忽略，实际走的还是默认 IP | 每个槽位强制独立 `--user-data-dir` + 禁非代理 WebRTC UDP + 自动按出口国家同步语言与 `TZ` |
| 🕵️ **隐藏遥测与复制目录串号** | 默认开启遥测上报，或直接拷贝 `.claude.json` 导致多号共用同一个 `userID` | `audit` 自动扫描重复 `userID` 与 Claude Desktop 混用；`harden` 一键关遥测并自动 `.bak-*` 备份 |

---

## 🧩 核心架构与防护拓扑

```mermaid
flowchart LR
    subgraph Local["本机多账号强隔离（Claude Defender）"]
        A1["👤 账号 default<br/>~/.claude + 隔离 Chrome"]
        A2["👤 账号 2<br/>~/.claude-2 + 隔离 Chrome"]
        A3["👤 账号 3<br/>~/.claude-3 + 隔离 Chrome"]
        A4["👤 账号 N<br/>~/.claude-N + 隔离 Chrome"]
    end

    subgraph Gate["🚧 证据门禁 Fail-Closed"]
        G["TCP 可达 · 真实出口 IP<br/>非受限区 · 0 撞 IP · 0 公网 IPv6"]
    end

    subgraph Clash["⚙️ Clash Verge Rev / Mihomo（独立端口 + 防泄露规则）"]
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

完整核查矩阵与红线详解见 [redlines-and-checklist.md](skills/claude-defender/references/redlines-and-checklist.md)。

---

## 🔐 分级授权机制

配合 AI Agent 使用本 Skill 时，所有操作严格遵守三层权限边界，绝不静默动你的系统设置：

| 级别 | 操作范围 | 权限策略 | 代表命令 |
| :---: | :--- | :--- | :--- |
| 🟢 **Tier 0** | 只读体检与实测取证（零副作用） | 直接执行，输出客观证据 | `audit --json`、`probe`、`gate`、`--dry-run` |
| 🟡 **Tier 1** | 可逆本地配置（自动 `.bak-*` 备份） | 说明改动清单后执行 | `clash` 生成脚本、`slots set`、`harden`（写 `settings.json`）、启动隔离 Chrome |
| 🔴 **Tier 2** | 系统级 / 全局网络变更 | **必须由你明确确认**后执行 | 修改系统时区、关闭主 Chrome/Edge 加固 DoH、重载 Clash 核心、关闭公网 IPv6 |

---

## 🚀 快速开始（5 分钟落地）

### 方式一：一键安装为 Agent Skill（推荐）

```bash
npx skills add dogclass/claude-defender
```

安装完成后，在 **Claude Code / Antigravity / Codex / Cursor** 中直接对话：
- *「用 claude-defender 帮我体检本机的 Claude 多账号防封环境」*
- *「我有 3 条静态住宅 ISP，帮我生成 Clash 多端口分流脚本并做好防泄露加固」*
- *「排查一下我为什么出现 DNS 泄露或 Couldn't verify your browser」*

### 方式二：直接运行零依赖 CLI（Node.js >= 18）

```bash
git clone https://github.com/dogclass/claude-defender.git
cd claude-defender
```

#### 第 1 步：只读体检（零修改，先看现状与安全分）

```bash
node scripts/claude-defender.mjs audit
# 已有本地代理端口时一并探测出口 IP、时区与防撞检测
node scripts/claude-defender.mjs audit --ports 7898,7901,7902,7903
```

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

#### 第 2 步：一键生成 Clash Verge Rev 多端口防封脚本

在本地准备 `proxies.txt`（每行一条你自己的静态住宅 ISP，支持 `http://`、`socks5://` 或 `IP:端口:账号:密码`，**严禁提交 Git**）：

```text
http://用户名:密码@198.51.100.10:20001
http://用户名:密码@198.51.100.11:20002
socks5://用户名:密码@203.0.113.20:20003
```

运行生成器并同步写入本机账号清单（`~/.claude-defender/accounts.json`）：

```bash
node scripts/claude-defender.mjs clash --in proxies.txt --out Script.js --save-manifest
```

将 `Script.js` 粘贴进 **Clash Verge Rev → 订阅 → 右键「全局扩展脚本」**，刷新订阅并重启核心。

#### 第 3 步：一键加固遥测 + 主浏览器 DoH / WebRTC

```bash
# 先预演确认变更范围
node scripts/claude-defender.mjs harden --browser --dry-run

# 加固所有 ~/.claude* 目录关闭遥测（自动备份 .bak-*）
node scripts/claude-defender.mjs harden

# 彻底关闭 Chrome / Edge 后，加固全部 Profile 的安全 DoH 与 WebRTC
node scripts/claude-defender.mjs harden --browser
```

#### 第 4 步：证据门禁验收 & 隔离启动

```bash
# 1. 严格门禁验收（验证端口 + 出口 IP + 非受限区 + 跨槽位 0 撞 IP + 0 公网 IPv6）
node scripts/claude-defender.mjs gate --proxy http://127.0.0.1:7901 --peers http://127.0.0.1:7898,http://127.0.0.1:7902

# 2. 打开账号 2 独立隔离 Chrome（严格门禁 + 自动对齐出口语言与时区）
node scripts/claude-defender.mjs browser --slot 2 --strict --auto-tz

# 3. 启动账号 2 专属 Claude Code（严格门禁 + 独立配置目录 + 关遥测 + 清洗冲突环境变量）
node scripts/claude-defender.mjs run --slot 2 --strict --auto-tz --tool claude
```

---

## 🧭 三大隔离路线选型

| 路线 | 核心方案 | 资源开销 | 隔离度 | 最适合人群 | 详细文档 |
| :--- | :--- | :---: | :---: | :--- | :--- |
| 🅰️ **本机多槽位强隔离**（默认推荐） | Clash 独立端口 + 隔离 Chrome + 隔离 CLI + 证据门禁 | 极低 | 高 | 主力开发机跑 1~10 个账号，零虚拟化损耗，直接改本机代码 | [本机路线](skills/claude-defender/references/architecture-routes.md) |
| 🅱️ **轻量化虚拟机 / Cage 模式** | Hyper-V / UTM / KVM 独立客机 + 克隆重置 `machine-id`/MAC + 最小目录挂载 | 中 | 极高 | 宿主机残留复杂、或同机反复触发设备指纹风控 | [VM 实战指南](skills/claude-defender/references/vm-isolation-guide.md) |
| 🅲 **海外独立 VPS / 远端开发机** | 原生住宅 VPS 或云主机+外挂 ISP、VS Code Remote-SSH、4G Swap 防 OOM、Tailscale 远控 | 本机 0 开销 | 极高 | 24/7 无人值守跑任务、手机远程操控或纯海外原生环境 | [VPS 实战指南](skills/claude-defender/references/vps-remote-guide.md) |

配套进阶手册：
- 🔥 **全机 IPv4-Only & 防火墙 Kill-Switch（含三平台一键回滚）**：[firewall-and-ipv4.md](skills/claude-defender/references/firewall-and-ipv4.md)
- 💳 **账号冷启动、合规订阅渠道、封号申诉与废弃槽位痕迹清理**：[account-lifecycle-and-recovery.md](skills/claude-defender/references/account-lifecycle-and-recovery.md)
- 🩺 **防封底线矩阵与高频故障排障手册**：[redlines-and-checklist.md](skills/claude-defender/references/redlines-and-checklist.md)

---

## 🛠️ CLI 命令速查

| 子命令 | 核心参数 | 作用 |
| :--- | :--- | :--- |
| `audit` | `[--ports ...] [--json]` | 本机全项体检：时区、公网 IPv6、`userID` 串号、遥测、浏览器 DoH/WebRTC、端口实测与安全评分 |
| `probe` | `--proxy <url1,url2> [--json]` | 经代理实测真实出口 IP、国家、时区、Cloudflare PoP 与跨端口撞 IP 检测 |
| `gate` | `--proxy <url> [--peers <urls>] [--require-tz-match] [--json]` | 证据门禁闸门：全部通过退出码 `0`，失败/证据不足返回 `1`，撞 IP 返回 `2` |
| `clash` | `--in <file> --out <Script.js> [--start-port 7898] [--save-manifest]` | 生成 Clash Verge Rev / Mihomo 防封全局扩展脚本并可选写入本地槽位清单 |
| `slots` | `list \| set --slot <名> --proxy <url> [--tz <IANA>] \| remove --slot <名>` | 管理本机 `~/.claude-defender/accounts.json` 账号端口清单 |
| `harden` | `[--accounts ...] [--browser] [--dry-run]` | 一键关闭 Claude CLI 遥测（自动备份），可选加固 Chrome/Edge 全部 Profile 的 DoH 与 WebRTC |
| `browser` | `--slot <名> [--proxy <url>] [--strict] [--auto-tz] [--url <地址>]` | 启动独立 `--user-data-dir` 隔离 Chrome，自动防 DoH/WebRTC/本地 DNS 泄露 |
| `run` | `--slot <名> [--proxy <url>] [--tool claude\|codex] [--strict] [--auto-tz] -- [参数]` | Fail-Closed 启动隔离 Claude Code / Codex，自动注入 `CLAUDE_CONFIG_DIR` 与防遥测变量 |
| `cleanup` | `--slot <名> [--dry-run \| --apply] [--allow-default]` | 废弃/被封槽位安全归档清理（默认只读预演，归档至 `~/.claude-defender/archive/`，100% 可逆） |
| `killswitch-plan` | `[--os win\|mac\|linux] [--proxy-port 7898] [--json]` | 只读生成适配当前系统的「禁用公网 IPv6 + 防火墙防直连 Kill-Switch + 一键回滚」命令清单 |

---

## ❓ 常见问题与排障

<details>
<summary><b>1. 登录报 <code>Couldn't verify your browser</code> 或人机验证无限转圈？</b></summary>

- 确认使用 `browser --slot <名> --strict` 打开独立目录的 Chrome，而非复用已有浏览器进程。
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

- 浏览器运行时会持续将内存中的 `Local State` / `Preferences` 写回磁盘，直接修改会被覆盖。请彻底退出浏览器（含系统托盘后台进程）后再执行。

</details>

更多排障细节见 [redlines-and-checklist.md](skills/claude-defender/references/redlines-and-checklist.md)。

---

## 📂 仓库结构

```text
claude-defender/
├── assets/
│   └── banner.jpg                        # 项目封面壁纸
├── scripts/
│   ├── claude-defender.mjs               # 独立跨平台 CLI 工具（零依赖，Node 18+）
│   └── claude-defender.test.mjs          # 内置 node:test 自动化测试套件
├── skills/
│   └── claude-defender/
│       ├── SKILL.md                      # Agent Skill 主指令（四阶段工作流 + 分级授权）
│       ├── scripts/
│       │   └── claude-defender.mjs       # 与根目录字节一致的 Skill 内置脚本
│       └── references/
│           ├── architecture-routes.md            # 路线 A：本机多槽位架构与终端快捷配置
│           ├── vm-isolation-guide.md             # 路线 B：轻量化虚拟机 / Cage 隔离实战
│           ├── vps-remote-guide.md               # 路线 C：海外独立 VPS 与远端开发机指南
│           ├── firewall-and-ipv4.md              # 全机 IPv4-Only 与三平台防火墙 Kill-Switch
│           ├── account-lifecycle-and-recovery.md # 订阅渠道、养号节奏、封号申诉与痕迹清理
│           └── redlines-and-checklist.md         # 防封底线、验收矩阵与排障手册
├── README.md
└── LICENSE
```

---

## 🧪 运行测试

```bash
node --test scripts/claude-defender.test.mjs
```

---

## 🙏 致谢与参考

本项目在多账号长期实战基础上，吸收并致敬以下优秀社区项目的防护理念：

- **[Claude-Guardian](https://github.com/Claude-Guardian/Claude-Guardian)** — 四维交互式评估、分级授权机制、账号/支付底线与多路线架构决策思想。
- **[Claude-Cage](https://github.com/Lee-xeo/Claude-Cage)** — 证据门禁 Fail-Closed（检查失败或证据不完整时阻止放行）、代理 IP 自动同步时区/语言及全链路隔离理念。
- **[Loop（回环）](https://github.com/dogclass/loop)** — 多账号独立端口绑定与防串号工程实践。

---

## 📄 免责声明与开源协议

- 本项目仅用于提升个人合法订阅账号的网络稳定性、隐私安全与本地多环境隔离体验，请自觉遵守相关服务条款。
- 基于 [MIT License](LICENSE) 开源。欢迎提交 Issue / PR，如果对你有用欢迎点一个 ⭐ Star！
