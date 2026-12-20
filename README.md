# Claude Defender

一套实战验证的 **Claude / Claude Code 多账号防封与全链路隔离方案**，同时提供：

1. **标准 Agent Skill**（`skills/claude-defender/`）：支持 Antigravity、Claude Code、Codex、Cursor 等支持 Agent Skills 的 AI 助手，按「四维评估 → 只读体检 → 架构选型 → 分级授权实施 → 证据门禁验收」全自动引导落地。
2. **零依赖跨平台 CLI 工具**（`scripts/claude-defender.mjs`）：仅依赖 Node.js 18+ 内置模块，支持 Windows / macOS / Linux，开箱即用。

> 本项目不含任何硬编码 IP、账号凭据或个人信息，所有代理配置与映射清单均仅保存在用户本机目录（`~/.claude-defender/accounts.json`）。

---

## 核心特性

- **1 账号 = 1 独立静态住宅 IP 端口**：自动生成 Clash Verge Rev / Mihomo 全局扩展脚本，前置中转组支持 `fallback` 自动故障转移（机场单节点波动不换出口 IP），为每个账号分配独立本机监听端口（自动避开 `7897/7899/7900`）。
- **证据门禁 Fail-Closed（绝不静默直连）**：`gate` / `--strict` 启动前强制实测 5 项证据——代理端口可达、真实出口 IP 解析成功、非受限地区、与其他账号零 IP 碰撞、本机 0 公网 IPv6；任一项失败或证据不完整直接拒绝启动。
- **全链路 DNS / WebRTC / QUIC / IPv6 防泄露**：
  - Clash 侧：`respect-rules: true` + `1.1.1.1/8.8.8.8` DoH + `DOMAIN-SUFFIX,cloudflare-dns.com` 走静态出口 + 封堵 `UDP 443 (QUIC)` + `ipv6: false`，彻底解决中国运营商与香港 PoP DNS 泄露。
  - 浏览器侧：自动为隔离 Chrome 与主浏览器全部 Profile 加固 Cloudflare Secure DoH、禁用非代理 WebRTC UDP、关闭 DNS 预取，并附带 `--host-resolver-rules` 防止本地 DNS 解析泄露。
- **自动时区 & 语言对齐**：支持 `--auto-tz`，通过代理实测出口 IP 所在国家与时区，自动为子进程注入 `TZ` 并为隔离 Chrome 匹配对应 `accept_languages`（如美区 `en-US,en`、日区 `ja-JP,ja,en`）。
- **防遥测 & 账号串号检测**：自动扫描全部 `~/.claude*` 目录，检测重复 `userID` 串号、残留自定义接口和 Claude Desktop 混用风险，并一键写入 `DISABLE_TELEMETRY=1`、`DISABLE_ERROR_REPORTING=1`、`DISABLE_BUG_COMMAND=1`（修改前自动 `.bak-*` 备份）。
- **面向 AI Agent 的结构化输出**：`audit --json`、`probe --json`、`gate --json` 输出标准评分与 `PASS / WARN / BLOCK` 结论。

---

## 拓扑示意

```text
[账号 default]  ~/.claude   + 隔离Chrome(default)  ──► 127.0.0.1:7898 ──► 静态住宅 ISP #1 ┐
[账号 2]        ~/.claude-2 + 隔离Chrome(2)        ──► 127.0.0.1:7901 ──► 静态住宅 ISP #2 ├──► AI前置-自动故障转移 ──► 机场节点
[账号 3]        ~/.claude-3 + 隔离Chrome(3)        ──► 127.0.0.1:7902 ──► 静态住宅 ISP #3 │    (中转自动切换，外层 ISP IP 永不变)
[账号 4]        ~/.claude-4 + 隔离Chrome(4)        ──► 127.0.0.1:7903 ──► 静态住宅 ISP #4 ┘
```

---

## 安装方式

### 方式一：作为 Agent Skill 安装（推荐）

```bash
npx skills add dogclass/claude-defender
```

安装完成后，直接在 Claude Code / Antigravity / Codex 中对 AI 说：
- 「帮我体检一下本机的 Claude 多账号防封环境」
- 「我有 3 条静态住宅 ISP，帮我配置 Clash 多端口分流和账号隔离」
- 「排查一下我为什么出现 DNS 泄露或 Couldn't verify your browser」

### 方式二：独立使用 CLI 脚本（无需安装依赖）

环境要求：**Node.js >= 18**（零 `npm install`）。

```bash
git clone https://github.com/dogclass/claude-defender.git
cd claude-defender
node scripts/claude-defender.mjs --help
```

---

## 快速上手（5 分钟落地）

### 1. 本机只读体检（零修改）

```bash
node scripts/claude-defender.mjs audit
# 机器可读 JSON（适合交给 AI Agent 分析）
node scripts/claude-defender.mjs audit --json
```

### 2. 生成 Clash Verge Rev 全局扩展脚本

准备一个本地临时文件 `proxies.txt`（每行一条静态住宅 ISP，使用你自己的代理地址，**不要提交到 Git**）：

```text
# 示例格式（RFC 5737 文档占位 IP，请替换为你的真实静态 ISP）
http://用户名:密码@198.51.100.10:20001
http://用户名:密码@198.51.100.11:20002
socks5://用户名:密码@203.0.113.20:20003
```

运行生成器并同步保存本地端口清单（`~/.claude-defender/accounts.json`）：

```bash
node scripts/claude-defender.mjs clash --in proxies.txt --out Script.js --save-manifest
```

将生成的 `Script.js` 粘贴到 **Clash Verge Rev → 订阅 → 右键「全局扩展脚本」**，刷新订阅并重启核心。

### 3. 加固 Claude 账号遥测与浏览器安全配置

```bash
# 先预演确认变更
node scripts/claude-defender.mjs harden --browser --dry-run

# 加固所有 ~/.claude* 目录防遥测
node scripts/claude-defender.mjs harden

# 彻底关闭主 Chrome / Edge 后，加固全部 Profile 的安全 DoH + WebRTC
node scripts/claude-defender.mjs harden --browser
```

### 4. 证据门禁验收（确认 0 撞 IP、0 泄露）

```bash
# 批量探测所有本地端口的出口 IP、地区、时区与 Cloudflare PoP
node scripts/claude-defender.mjs probe --proxy http://127.0.0.1:7898,http://127.0.0.1:7901,http://127.0.0.1:7902

# 单槽位严格门禁（可嵌入脚本作为启动前闸门）
node scripts/claude-defender.mjs gate --proxy http://127.0.0.1:7901 --peers http://127.0.0.1:7898,http://127.0.0.1:7902
```

### 5. 隔离启动浏览器登录与 Claude Code

```bash
# 打开账号 2 独立隔离 Chrome（严格门禁 + 自动对齐出口语言/时区）
node scripts/claude-defender.mjs browser --slot 2 --strict --auto-tz

# 启动账号 2 专属 Claude Code（严格门禁 + 隔离配置目录 + 关闭遥测 + 防环境变量串号）
node scripts/claude-defender.mjs run --slot 2 --strict --auto-tz --tool claude
```

---

## 命令总览

| 子命令 | 说明 |
| :--- | :--- |
| `audit [--ports ...] [--json]` | 本机防封体检：时区、公网 IPv6、`~/.claude*` `userID` 串号/遥测、浏览器 DoH/WebRTC、端口出口实测与风险评分 |
| `probe --proxy <urls> [--json]` | 经代理通道实测真实出口 IP、国家、时区、Cloudflare 节点与跨端口撞 IP 预警 |
| `gate --proxy <url> [--peers <urls>] [--require-tz-match] [--json]` | 证据门禁 Fail-Closed 闸门：全项实测通过返回退出码 `0`，失败/证据不足返回 `1`，撞 IP 返回 `2` |
| `clash --in <file> --out <Script.js> [--start-port 7898] [--save-manifest]` | 生成 Clash Verge Rev / Mihomo 多端口链式防封全局扩展脚本 |
| `slots list \| set \| remove` | 管理本机 `~/.claude-defender/accounts.json` 账号端口清单 |
| `harden [--accounts ...] [--browser] [--dry-run]` | 一键关闭 Claude CLI 遥测（自动备份），可选加固主 Chrome/Edge 全部 Profile 的 DoH 与 WebRTC |
| `browser --slot <name> [--proxy <url>] [--strict] [--auto-tz]` | 启动完全独立 `--user-data-dir` 的隔离 Chrome，自动防 DoH/WebRTC/本地 DNS 泄露 |
| `run --slot <name> [--proxy <url>] [--tool claude\|codex] [--strict] [--auto-tz]` | Fail-Closed 启动隔离 Claude Code / Codex 进程，自动注入 `CLAUDE_CONFIG_DIR` 与防遥测变量 |

---

## 仓库结构

```text
claude-defender/
├── README.md
├── LICENSE
├── scripts/
│   ├── claude-defender.mjs               # 独立跨平台 CLI 工具（零依赖，Node 18+）
│   └── claude-defender.test.mjs          # 内置 node:test 自动化测试套件
└── skills/
    └── claude-defender/
        ├── SKILL.md                    # Agent Skill 主指令（四阶段工作流 + 分级授权）
        ├── scripts/
        │   └── claude-defender.mjs       # 与根目录保持字节一致的 Skill 内置脚本
        └── references/
            ├── architecture-routes.md  # 三大隔离路线对比（本机多槽位 / 轻量化虚拟机 / 海外 VPS）
            └── redlines-and-checklist.md # 账号/支付红线、验收矩阵与高频排障手册
```

---

## 致谢与参考

本方案在实战打磨基础上，参考并吸收了社区优秀开源项目的防护思路：

- [Claude-Guardian](https://github.com/Claude-Guardian/Claude-Guardian) — 交互式四维评估、分级授权机制、账号/支付红线与多路线架构决策理念。
- [Claude-Cage](https://github.com/Lee-xeo/Claude-Cage) — 证据门禁 Fail-Closed（检查失败或证据不完整时阻止放行）、代理 IP 自动同步时区/语言以及全链路隔离思路。
- [Loop（回环）](https://github.com/dogclass/loop) — 多账号独立端口绑定与防串号工程实践。

---

## 免责声明与协议

- 本项目仅用于提升个人合法订阅账号的网络稳定性、隐私安全与本地多环境隔离体验，请遵守相关服务提供商的使用条款。
- 基于 [MIT License](LICENSE) 开源。
