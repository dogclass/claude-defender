# 架构路线选型与多端集成指南

不同使用强度、账号数量和风险历史，适合不同的隔离层级。先按决策表选定路线，再落地执行。

---

## 一、三大隔离路线对比

| 维度 | 路线 A：本机多槽位强隔离（推荐默认） | 路线 B：轻量化虚拟机 / 容器（Cage 模式） | 路线 C：海外独立 VPS / 远端执行机 |
| :--- | :--- | :--- | :--- |
| **核心原理** | Clash 链式代理按端口分流 + 独立 `~/.claude-N` + 独立 Chrome `--user-data-dir` + 证据门禁 Fail-Closed | 独立 Linux VM / 沙箱承载 Claude，网络与硬件指纹与宿主机彻底解耦 | 原生海外云主机（或挂静态住宅出口），本地仅 SSH/Web 操控 |
| **资源开销** | 极低（无需虚拟化） | 中（需 2~4GB 内存与虚拟化支持） | 宿主机零开销，按月付 VPS 费用 |
| **本机工程代码访问** | 零门槛，直接读写本机项目目录 | 需目录挂载 / MCP 桥接 | 需 Git 同步或远程开发 |
| **网络/DNS/指纹隔离度** | 高（全链路显式代理 + 禁 QUIC + DoH + WebRTC + 独立浏览器目录） | 极高（OS 级网络栈与设备指纹完全隔离） | 极高（原生海外网络环境） |
| **多账号扩展能力** | 极强（加 1 条 ISP = 多开 1 个端口 + 1 个槽位） | 强（1 账号 1 轻量镜像或独立配置） | 中（多号仍需独立出口 IP 或多台机器） |
| **最适用人群** | 主力开发机跑 1~10 个 Claude Code / 网页账号，追求稳、快、无感切换 | 宿主机装过复杂国产/代理软件难清理干净，或同机反复触发设备指纹风控 | 24/7 后台自动化跑单、手机端远程操控、不希望本机留任何代理痕迹 |

### 决策树

```text
是否需要 24/7 无人值守后台运行或纯远程操控？
 ├─ 是 → 路线 C（海外独立 VPS + 如为高风控机房 IP 再挂静态住宅出口）
 └─ 否 → 宿主机是否曾多次触发「同设备连坐封号」或无法清理系统级残留？
          ├─ 是 → 路线 B（轻量化 Linux VM / Claude-Cage 思路，物理隔离 OS 指纹与网络栈）
          └─ 否 → 路线 A（本机多槽位强隔离，直接用 claude-defender.mjs 全自动落地）
```

---

## 二、路线 A 完整拓扑（本机多账号最稳实战架构）

```text
[账号 default]  ~/.claude   + 隔离Chrome(default)  ──► 127.0.0.1:7898 ──► 静态住宅 ISP #1 ┐
[账号 2]        ~/.claude-2 + 隔离Chrome(2)        ──► 127.0.0.1:7901 ──► 静态住宅 ISP #2 ├──► AI前置-自动故障转移 ──► 机场节点
[账号 3]        ~/.claude-3 + 隔离Chrome(3)        ──► 127.0.0.1:7902 ──► 静态住宅 ISP #3 │    (机场波动自动切，外层 ISP IP 永远不变)
[账号 4]        ~/.claude-4 + 隔离Chrome(4)        ──► 127.0.0.1:7903 ──► 静态住宅 ISP #4 ┘
```

### 为什么这套架构稳定？

1. **出口 IP 绝对固定且互不交叉**：每个账号拥有专属的静态住宅 ISP IP，机场前置线路仅负责加速跨境中转；即使机场单节点掉线，Clash 的 `fallback` 组会自动切到备用中转节点，Anthropic 看到的依然是同一个干净的美国家宽 IP。
2. **端口级物理绑定 + Fail-Closed**：每个账号的终端和隔离 Chrome 均显式指定各自本地端口，启动前由 `claude-defender.mjs` 先过证据门禁（TCP + 真实出口 IP + 非受限地区 + 跨槽位不撞 IP + 0 公网 IPv6）；任一条件失败直接拒绝启动，绝不回落本机网络。
3. **四端全链路一致**：
   - **网页登录**：独立 `--user-data-dir` Chrome + 强制 Cloudflare Secure DoH + `--host-resolver-rules` + 禁 WebRTC 非代理 UDP + 自动匹配出口语言/时区。
   - **CLI OAuth 回调**：`NO_PROXY=localhost,127.0.0.1,::1` 确保本地 OAuth 回调端口不误入代理，而认证与 API 全走槽位专属代理。
   - **Claude Code 运行**：进程级 `CLAUDE_CONFIG_DIR` + `HTTP(S)_PROXY` + 关闭三大遥测变量 + 清除可能冲突的 `ANTHROPIC_*` 环境变量。
   - **额度刷新 / 后台轮询**：同样绑定到该槽位专属代理端口，不走全局默认代理。

---

## 三、Windows Terminal / Shell 多账号快捷入口配置

完成 `clash --save-manifest`（或 `slots set`）后，可在 Windows Terminal、PowerShell、Zsh 中配置独立快捷键，做到一键隔离启动：

### PowerShell / Bash 别名示例

```powershell
# PowerShell ($PROFILE)
function claude1 { node "$HOME/.agents/skills/claude-defender/scripts/claude-defender.mjs" run --slot default --strict --auto-tz --tool claude -- @args }
function claude2 { node "$HOME/.agents/skills/claude-defender/scripts/claude-defender.mjs" run --slot 2 --strict --auto-tz --tool claude -- @args }
function claude3 { node "$HOME/.agents/skills/claude-defender/scripts/claude-defender.mjs" run --slot 3 --strict --auto-tz --tool claude -- @args }

function claude-web {
  param([string]$Slot = "default")
  node "$HOME/.agents/skills/claude-defender/scripts/claude-defender.mjs" browser --slot $Slot --strict --auto-tz
}
```

```bash
# macOS / Linux (~/.zshrc or ~/.bashrc)
alias claude1='node ~/.agents/skills/claude-defender/scripts/claude-defender.mjs run --slot default --strict --auto-tz --tool claude --'
alias claude2='node ~/.agents/skills/claude-defender/scripts/claude-defender.mjs run --slot 2 --strict --auto-tz --tool claude --'
alias claude-web='node ~/.agents/skills/claude-defender/scripts/claude-defender.mjs browser --strict --auto-tz --slot'
```

### 与多账号调度面板集成

如果使用支持多账号额度监控与自动调度的面板工具（例如开源的 `dogclass/loop` 等），只需将面板中每个账号槽位的独立代理填写为 `claude-defender` 分配的本地端口（如 `http://127.0.0.1:7898`、`http://127.0.0.1:7901`...），即可实现「终端手动运行」与「面板自动调度/额度查询」完全共用同一套静态出口，零串号风险。
