---
name: claude-defender
description: >-
  Claude / Claude Code 多账号防封、独立静态住宅 IP 隔离、Clash Verge Rev 链式代理与防 DNS/WebRTC/IPv6/遥测泄露实战技能。
  支持只读体检评分、证据门禁 Fail-Closed 拦截、隔离 Chrome 与自动时区/语言对齐、全机 IPv4-Only 与防火墙 Kill-Switch、
  废弃槽位安全归档清理、账号冷启动/订阅/封号恢复，以及完整多路线落地指南（本机多槽位 / 轻量化虚拟机 VM / 海外独立 VPS）。
  触发场景：配置 Claude 多账号防封、搭建虚拟机或海外 VPS 运行 Claude、排查账号封禁或风控（Couldn't verify your browser / ECONNRESET / DNS 泄露 / 串号）、
  为多账号绑定独立静态 ISP、配置防火墙防直连或禁 IPv6、清理被封账号残留并申诉重建。
---

# Claude 多账号防封与全链路隔离（`claude-defender`）

本技能将单机多账号防封沉淀为**证据驱动、分级授权、Fail-Closed 兜底**的可复现工程流程，覆盖 **浏览器登录 → OAuth 回调 → Claude Code CLI 执行 → 额度刷新** 全链路，附带零依赖跨平台脚本 [claude-defender.mjs](scripts/claude-defender.mjs)（Node.js 18+，支持 Windows / macOS / Linux）。

---

## 核心原则与分级授权（必须遵守）

在执行任何排查或修改前，严格区分三个权限层级：

| 级别 | 范围 | 授权要求 | 示例 |
| :--- | :--- | :--- | :--- |
| **Tier 0（只读体检）** | 零副作用检测与实测取证 | 可直接执行，无需额外确认 | `audit --json`、`probe`、`gate`、检查 Clash/浏览器配置 |
| **Tier 1（可逆本地配置）** | 仅改用户目录配置文件，自动生成 `.bak-*` 备份 | 向用户说明改动清单后执行 | 生成 `Script.js`、`slots set`、`harden`（写 `settings.json`）、启动独立 `--user-data-dir` Chrome |
| **Tier 2（系统/全局变更）** | 影响系统网络、时区、正在运行的浏览器或代理核心 | **必须明确获得用户确认**后再执行 | 修改系统时区（`tzutil` / `timedatectl`）、关闭并加固主 Chrome/Edge、重载 Clash 核心、配置防火墙/禁用网卡 IPv6 |

**证据门禁原则（Evidence-First）**：
- 绝不凭「端口通了」或「应该没问题」放行。任何关于出口 IP、地区、DNS、IPv6、时区、遥测的结论，必须由脚本实测输出作为依据。
- 关键检查失败或证据不完整时，执行 **Fail-Closed**：宁可拒绝启动，绝不回落到本机网络或共享出口。

---

## 四阶段标准工作流

### 阶段 1：四维评估 + 只读体检（Tier 0）

先向用户确认（若用户已说明则跳过）：
1. **设备与系统**：Windows / macOS / Linux，是否同时运行多套 AI 工具（Claude Code / Codex / 浏览器网页版）。
2. **账号规模与历史**：单号还是多号？是否有新注册号或曾触发风控/封禁的记录？
3. **当前网络拓扑**：机场 + 静态住宅 ISP 链式代理、纯机场、还是海外直连 VPS？
4. **账号与支付卫生**：是否已踩过红线（见 [references/redlines-and-checklist.md](references/redlines-and-checklist.md)）。

随后立刻执行只读体检（获取结构化 JSON 证据）：

```bash
# 无端口清单时先做本机体检（支持 --html --open 生成暗色可视化体检仪表盘）
node scripts/claude-defender.mjs audit --json
node scripts/claude-defender.mjs audit --ports 7898,7901,7902,7903 --html --open
```

向用户简明汇报：安全评分、`PASS / WARN / BLOCK` 结论、阻断项与风险项，绝不跳过这一步直接乱改配置。

---

### 阶段 2：架构选型与红线核查

按需阅读 [references/architecture-routes.md](references/architecture-routes.md)，结合用户诉求给出路线建议：

- **路线 A（推荐默认）：本机多槽位强隔离** — `1 账号 = 1 独立配置目录 (~/.claude-N) = 1 本地代理端口 = 1 静态住宅 ISP + 1 独立 Chrome user-data-dir + Fail-Closed`。零虚拟机性能开销，最适合主力开发机（Windows / macOS / Linux）。
- **路线 B：轻量化虚拟机 / 容器隔离（Cage 模式）** — 在独立 Linux/macOS VM 内运行 Claude，物理断开宿主机网络栈与设备指纹，克隆 VM 必重置 `machine-id` / MAC，适合宿主机残留复杂或反复触发设备风控的场景。详见 [references/vm-isolation-guide.md](references/vm-isolation-guide.md)。
- **路线 C：海外独立 VPS / 远端开发机** — 原生双 ISP 住宅 VPS 或常规云主机 + 外挂静态 ISP，支持 VS Code Remote-SSH / `tmux` 保活 / 4G Swap 防 OOM / Tailscale 移动端操控，适合 24/7 无人值守任务。详见 [references/vps-remote-guide.md](references/vps-remote-guide.md)。

同时核查 [references/redlines-and-checklist.md](references/redlines-and-checklist.md) 中的**不可逾越底线**：
- 绝不共用同一个出口 IP 轮换登录多个 Claude 账号。
- 绝不混用 Claude Desktop 桌面端与多账号 CLI（桌面端单实例易串号）。
- 绝不直接复制 `.claude.json` 到其他账号目录（会复制 `userID` 造成同设备强关联）。
- 绝不触碰买来的成品号、第三方代充、共享信用卡、一次性接码邮箱、免费 VPN 浏览器扩展。

---

### 阶段 3：分级实施（三大模式一键装配脚本）

> 新手也可直接运行零依赖交互向导：`node scripts/claude-defender.mjs wizard`

- **路线 A（本机一键装配）**：
  - Windows：`powershell -ExecutionPolicy Bypass -File install\local-setup.ps1 -ProxiesFile .\proxies.txt`（支持 `-DryRun`）
  - macOS / Linux：`bash install/local-setup.sh --proxies ./proxies.txt`（支持 `--dry-run`）
  - 单独写入终端快捷命令：`node scripts/claude-defender.mjs shell-init --apply`（幂等写入 `claude1..N` / `claude-web` / `claude-audit` / `claude-gate`）
- **路线 B（轻量化 Linux VM / Docker 隔离舱）**：
  - 完整 VM 初始化：`sudo bash install/vm-bootstrap.sh --proxy http://<宿主机网关>:7898 --tz America/New_York --enable-killswitch`（支持 `--dry-run`）
  - 克隆 VM 防撞重置：`sudo bash install/vm-reset-identity.sh --hostname dev-slot-2`
  - Docker 轻量多开：`bash install/docker/docker-launch.sh --slot 2 --proxy http://host.docker.internal:7901`（Windows 用 `install\docker\docker-launch.ps1`）
- **路线 C（海外独立 VPS 一键装配 / 无 Clash SSH 隧道）**：
  - 原生住宅 VPS：`sudo bash install/vps-bootstrap.sh --mode native --enable-ufw`（支持 `--dry-run`）
  - 云主机外挂 ISP：`sudo bash install/vps-bootstrap.sh --mode isp --proxy http://127.0.0.1:7898 --enable-ufw`
  - 无 Clash 极简 SSH 隧道：`node scripts/claude-defender.mjs tunnel --host ubuntu@<vps> --port 7898 --slot default --save-manifest`
- **防手滑增强（按项目选号 + SessionStart 哨兵 Hook）**：
  - 在项目根目录放置 `.claude-slot`（内容写账号槽位名如 `2`），`run` / `browser` 不传 `--slot` 时自动命中该目录绑定槽位（配套快捷命令 `claude-auto`）。
  - 为全部 `~/.claude*` 安装 `SessionStart` 防泄露哨兵 Hook：`node scripts/claude-defender.mjs install-hook --apply`（先不加 `--apply` 可预演）。

#### 3.1 分步细粒度执行（路线 A 详细命令）

让用户提供自己的静态住宅 ISP 列表（保存在本地临时文件 `proxies.txt`，每行一条，支持 `http://账密@IP:端口`、`socks5://账密@IP:端口`、`IP:端口:账号:密码`，**严禁提交到任何仓库**）：

```bash
node scripts/claude-defender.mjs clash \
  --in proxies.txt \
  --out Script.js \
  --start-port 7898 \
  --save-manifest
```

生成的 `Script.js` 自动内置 7 项防护：
1. `keep-alive-idle/interval: 15` + `tcp-concurrent: true` + `global-client-fingerprint: chrome` + `ipv6: false`（治 `ECONNRESET` 与 TLS 指纹割裂）。
2. `sniffer` 域名嗅探（防纯 IP 连接逃逸规则）。
3. `dns.respect-rules: true` + 海外 `1.1.1.1 / 8.8.8.8` DoH + 国内 `geosite:cn,private` 走国内 DoH（彻底根治中国运营商 / 香港节点 DNS 泄露）。
4. 机场前置中转组 + `AI前置-自动故障转移`（`fallback` 组，单节点抖动自动切换，外层静态 ISP IP 始终不变）。
5. 跳过保留端口（`7897/7899/7900`），为每条 ISP 绑定 `127.0.0.1:7898 / 7901 / 7902 / ...` 独立监听端口。
6. 封堵 `UDP 443 (QUIC)`（防浏览器 QUIC 绕过 TCP 代理或触发握手异常）。
7. 将 `anthropic.com` / `claude.ai` / `challenges.cloudflare.com` / `cloudflare-dns.com` / `fpjs.io` 等风控与 DoH 域锁定走静态出口。

提示用户将 `Script.js` 导入 Clash Verge Rev 的「全局扩展脚本」，刷新订阅并重启核心（**Tier 2，由用户操作或明确授权**）。

#### 3.2 账号防遥测 & 浏览器 DoH / WebRTC 加固

```bash
# 先预演（Tier 0）
node scripts/claude-defender.mjs harden --browser --dry-run

# 加固所有 ~/.claude* 目录（写 DISABLE_TELEMETRY / DISABLE_ERROR_REPORTING / DISABLE_BUG_COMMAND，自动备份）（Tier 1）
node scripts/claude-defender.mjs harden

# 确认用户已彻底关闭主 Chrome/Edge 后，加固主浏览器全部 Profile 的安全 DoH + WebRTC（Tier 2）
node scripts/claude-defender.mjs harden --browser
```

#### 3.3 全链路隔离启动（浏览器登录 + CLI 运行）

```bash
# 打开账号 2 专属隔离 Chrome（强制走独立端口 + 严格门禁 + 自动按出口 IP 对齐语言/时区）
node scripts/claude-defender.mjs browser --slot 2 --strict --auto-tz

# 启动账号 2 专属 Claude Code（Fail-Closed 门禁 + 清洗冲突环境变量 + 强制独立配置目录与关闭遥测）
node scripts/claude-defender.mjs run --slot 2 --strict --auto-tz --tool claude
```

> 若用户未写入 `accounts.json` 清单，也可通过 `--proxy http://127.0.0.1:7901` 显式传入代理，或先执行：
> `node scripts/claude-defender.mjs slots set --slot 2 --proxy http://127.0.0.1:7901`

#### 3.4 系统时区对齐（Tier 2，需用户确认）

当 `audit` 或 `probe` 报告本机时区与主出口 IP 时区不一致时，向用户展示对应系统的精确命令，获确认后再执行：
- **Windows**：`tzutil /s "Eastern Standard Time"`（美东）或 `"Pacific Standard Time"`（美西）
- **macOS**：`sudo systemsetup -settimezone "America/New_York"`
- **Linux**：`sudo timedatectl set-timezone "America/New_York"`

#### 3.5 防火墙 Kill-Switch / 禁用公网 IPv6 与废弃槽位清理（按需）

```bash
# 生成当前系统的禁用公网 IPv6 与防火墙防直连规则及一键回滚命令（Tier 0 只读输出；执行需 Tier 2 授权）
node scripts/claude-defender.mjs killswitch-plan

# 若有被封或废弃槽位需要清理，先只读预演，确认后再可逆归档至 ~/.claude-defender/archive/
node scripts/claude-defender.mjs cleanup --slot 2 --dry-run
node scripts/claude-defender.mjs cleanup --slot 2 --apply
```

---

### 阶段 4：证据门禁验收（必须全部通过）

对所有已绑定槽位执行全量门禁和综合体检：

```bash
# 1. 多槽位交叉防撞 IP 实测
node scripts/claude-defender.mjs probe --proxy http://127.0.0.1:7898,http://127.0.0.1:7901,http://127.0.0.1:7902

# 2. 单槽位严格门禁（检查 TCP + 真实出口 IP + 非受限区 + 与其他槽位零碰撞 + 0 公网 IPv6）
node scripts/claude-defender.mjs gate --proxy http://127.0.0.1:7901 --peers http://127.0.0.1:7898,http://127.0.0.1:7902

# 3. 最终全量体检（目标：verdict = PASS）
node scripts/claude-defender.mjs audit --json
```

**验收通过标准（缺一不可）**：
- [ ] `audit` 结论为 `PASS`（0 个 `BLOCK` 项）。
- [ ] 每个槽位出口 IP 均互不相同，且国家/地区不在受限名单（`CN/HK/MO/RU/BY/IR/KP/CU/SY`）。
- [ ] Cloudflare Trace 节点（`CF:xxx`）落在出口 IP 同区域（如美东 `IAD`/`EWR`，绝不落 `HKG`/`SIN`）。
- [ ] 本机公网 IPv6 = 0，浏览器 DoH = `secure`，WebRTC = `disable_non_proxied_udp`。
- [ ] 所有 `~/.claude*` 目录均独立 `userID`，且已写入三大关闭遥测变量。

---

## 深入参考文档（按需加载）

- **总架构与路线 A（本机多槽位）**：三大路线决策树、拓扑与 PowerShell/Zsh/调度面板集成 → [references/architecture-routes.md](references/architecture-routes.md)
- **路线 B（轻量化虚拟机 / Cage 模式）**：Hyper-V/UTM/KVM 选型、网卡隔离、克隆重置 `machine-id`/MAC、目录挂载与快照基线 → [references/vm-isolation-guide.md](references/vm-isolation-guide.md)
- **路线 C（海外独立 VPS / 远端开发机）**：原生住宅 VPS vs 机房 VPS+ISP、Ubuntu/Windows RDP、4G Swap 防 OOM、`tmux`/Tailscale 远控 → [references/vps-remote-guide.md](references/vps-remote-guide.md)
- **全机 IPv4-Only 与防火墙 Kill-Switch**：三平台关闭公网 IPv6（含回滚）、Windows Firewall / macOS PF / Linux UFW 防直连与取证 → [references/firewall-and-ipv4.md](references/firewall-and-ipv4.md)
- **账号生命周期、订阅与封号恢复**：订阅渠道对比、新号冷启动节奏、申诉要点与废弃槽位痕迹清理 → [references/account-lifecycle-and-recovery.md](references/account-lifecycle-and-recovery.md)
- **防封红线与高频排障表**：`Couldn't verify your browser`、`ECONNRESET`、中国/香港 DNS 泄露、Chrome 多开复用进程陷阱 → [references/redlines-and-checklist.md](references/redlines-and-checklist.md)
