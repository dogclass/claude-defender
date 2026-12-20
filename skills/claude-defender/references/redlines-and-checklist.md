# 防封底线清单、风险核查表与高频故障排障

---

## 一、不可逾越的账号与支付红线（技术配置救不了的雷）

网络隔离再完美，一旦触碰以下红线仍会秒封或连坐：

1. **绝不购买成品号 / 共享拼车号 / 第三方代充**：黑卡拒付（Chargeback）与批量注册指纹是最常见的直接死因。
2. **绝不共用支付方式**：每个 Claude 账号应使用独立的支付渠道/虚拟卡或官方 App Store / Google Play 内购通道，不要用同一张卡反复给多个账号订阅。
3. **绝不使用一次性临时邮箱或廉价批量域名邮箱**：优先使用独立、有正常历史沉淀的主流邮箱（Gmail / Proton / Outlook / iCloud）。
4. **绝不混用 Claude Desktop 桌面端与多账号 CLI**：Claude Desktop 是单实例 Electron 应用，不方便按账号绑定独立端口与隔离配置目录；多账号用户请严格只用「隔离 Chrome + 隔离终端 CLI」。
5. **绝不直接拷贝 `.claude.json` 来新建账号槽位**：`.claude.json` 内含设备关联的 `userID`，直接复制会让两个账号共享同一 `userID` 造成关联。每个新槽位必须空目录起步，通过专属独立 IP 全新完成 OAuth 登录。
6. **绝不在登录浏览器中保留免费 VPN 扩展或代理切换插件**：免费扩展不仅污染 WebRTC/DNS，还会劫持请求头或突然切回脏 IP。
7. **避免高频无规律异地跳变**：固定静态住宅 ISP 后尽量长期稳定使用，不要在 US East / JP / SG / UK 之间一天来回切换。

---

## 二、全链路安全自检矩阵（验收清单）

| 防护层 | 检查项 | 合格标准 | 常见反面案例 |
| :--- | :--- | :--- | :--- |
| **出口 IP 层** | 静态住宅 ISP 质量 | 原生住宅/ISP ASN，低欺诈分，非机房段，非受限国家 | 机场万人骑节点、低价机房 IP、HK/SG 中转直出 |
| **账号隔离层** | 出口 IP 绑定 | 1 账号 = 1 独立本地端口 = 1 独立 ISP，跨槽位 0 碰撞 | 多个账号共用 7897 全局端口轮换 |
| **失败兜底层** | Fail-Closed 门禁 | 代理不通 / IP 碰撞 / 证据不完整时直接拦截拒绝启动 | 代理挂了自动回落直连，瞬间暴露真实 IP |
| **DNS 防泄露** | Clash + 浏览器 DoH | Clash `respect-rules: true` + 海外 DoH；Chrome `mode: secure` + `cloudflare-dns.com` 走静态出口 | DNS 走本机电信/移动 `223.5.5.5`，或落到 `HKG` 香港节点 |
| **UDP / QUIC** | 禁 QUIC + WebRTC | Clash 规则 `REJECT` UDP 443；Chrome `disable_non_proxied_udp` | 浏览器 QUIC 绕过代理或 WebRTC 暴露局域网/公网真实 IP |
| **IPv6 策略** | IPv4-Only | 宿主机无公网 IPv6 泄露，Clash `ipv6: false` | 运营商下发公网 IPv6 直接绕过 IPv4 代理 |
| **环境指纹层** | 时区与语言一致 | 宿主机/进程时区与出口 IP 所在时区匹配，Chrome `accept_languages` 匹配地区 | 出口美东 IP，系统却是 `Asia/Shanghai` + 纯中文头 |
| **遥测隐私层** | Claude CLI 遥测 | 全部 `~/.claude*` 写入 `DISABLE_TELEMETRY=1`、`DISABLE_ERROR_REPORTING=1`、`DISABLE_BUG_COMMAND=1` | 默认开启遥测持续上报宿主环境指纹 |
| **OAuth 回调** | `NO_PROXY` 豁免 | `NO_PROXY=localhost,127.0.0.1,::1` | `/login` 本地回调被代理拦截导致登录卡死 |

---

## 三、高频实战故障排障

### 1. 网页登录报 `Couldn't verify your browser` 或 Cloudflare Turnstile 无限转圈
- **常见根因**：
  1. Edge 增强 Web 安全性（Super Duper Secure Mode）或第三方扩展拦截了人机校验脚本。
  2. 浏览器 `challenges.cloudflare.com`、`fpjs.io`、`cloudflare-dns.com` 没和 `claude.ai` 走同一个静态出口，导致风控看到「主站 IP ≠ 校验 IP」。
  3. 开了 Chrome 却没指定独立 `--user-data-dir`，导致参数被已运行的 Chrome 吞掉，`--proxy-server` 根本没生效！
- **解法**：使用 `node scripts/claude-defender.mjs browser --slot <名> --strict --auto-tz` 启动全新独立 `--user-data-dir` 的 Chrome 窗口，并确保 Clash 规则包含完整 Cloudflare/Fingerprint 域名走 `AI-ISP-EXIT`。

### 2. DNS 泄露检测出现中国运营商（China Mobile / Telecom）或香港 Cloudflare（HKG）
- **根因**：
  - Clash 未设置 `respect-rules: true`，导致海外域名 DNS 请求走了机场默认出口或国内 DNS。
  - 规则只写了精确 `DOMAIN,cloudflare-dns.com`，漏掉了 Chrome 安全 DoH 实际请求的 `chrome.cloudflare-dns.com`！
- **解法**：使用本脚本生成的 `Script.js`，同时确保：
  - Clash DNS 配置 `respect-rules: true` + `nameserver: ["https://1.1.1.1/dns-query", "https://8.8.8.8/dns-query"]`。
  - 规则使用 `DOMAIN-SUFFIX,cloudflare-dns.com,AI-ISP-EXIT`（覆盖 `chrome.cloudflare-dns.com`）。
  - 浏览器安全 DoH 模板设为 `https://chrome.cloudflare-dns.com/dns-query`。
  - 验证方式：访问 `https://chrome.cloudflare-dns.com/cdn-cgi/trace`，确认 `loc=US`（或你的出口国家）且 `colo` 为出口当地机房。

### 3. Claude Code 频繁 `ECONNRESET` / `API Error` / 流式断连
- **根因**：
  - 机场前置单节点丢包抖动，且未配置 `fallback` 自动故障转移。
  - Clash 默认长连接保活时间过长，NAT 超时后半开连接被静默切断。
  - HTTP/3 (QUIC) 在链式代理上丢包触发重置。
- **解法**：本脚本生成的 `Script.js` 已内置 `keep-alive-idle: 15`、`keep-alive-interval: 15`、`tcp-concurrent: true`、`UDP 443 REJECT` 与 `AI前置-自动故障转移` 组。

### 4. Chrome 多开代理不生效（明明传了 `--proxy-server` 却还是走默认 IP）
- **根因**：Chromium 只要检测到同一个 `--user-data-dir` 已有进程存活，就会把新命令转发给旧进程打开新标签页，直接忽略命令行上的 `--proxy-server`！
- **解法**：每个账号必须使用**完全独立的 `--user-data-dir`**（`claude-defender.mjs browser --slot <name>` 已自动隔离到 `~/.claude-defender/profiles/claude-<slot>`）。

### 5. `harden --browser` 提示跳过 Chrome / Edge
- **根因**：浏览器在退出前会持续把内存中的 `Local State` 和 `Preferences` 写回磁盘，运行中修改会被覆盖甚至损坏。
- **解法**：彻底关闭所有浏览器窗口及托盘后台进程后再执行 `node scripts/claude-defender.mjs harden --browser`。
