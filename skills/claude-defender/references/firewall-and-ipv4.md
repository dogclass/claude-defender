# 全机 IPv4-Only 与防火墙 Kill-Switch 防直连指南

> [!CAUTION]
> **Tier 2 高权限操作提醒**：修改网卡 IPv6 设置和系统防火墙会影响整机网络连接。**在执行任何一条防火墙规则前，务必先确认回滚命令已保存在手边**；AI Agent 必须向用户展示具体规则并获明确授权后方可操作。
> 可先运行只读命令生成适配当前平台的规则模板与回滚命令：
> `node scripts/claude-defender.mjs killswitch-plan`

---

## 一、为什么要做 IPv4-Only + 防火墙 Kill-Switch

1. **公网 IPv6 绕过陷阱**：国内家庭宽带与校园网普遍已下发公网 IPv6 地址。若代理或规则仅覆盖 IPv4，浏览器、Node.js 或 CLI 会通过 Happy Eyeballs 优先直连目标服务的 IPv6 地址，瞬间暴露本机真实位置。
2. **子进程忽略代理变量陷阱**：`claude-defender.mjs run` 会为进程注入 `HTTP_PROXY`/`HTTPS_PROXY` 并在启动前执行门禁校验；但某些原生二进制工具、系统更新或手动误开的窗口可能无视代理环境变量直接出网。此时就需要 **Clash IPv6 拒绝规则 + 系统级防火墙 Kill-Switch** 双重兜底。

---

## 二、第一层：Clash Verge Rev / Mihomo 强制 IPv4-Only

使用 `claude-defender.mjs clash` 生成的全局扩展脚本已自动写入：
- `config.ipv6 = false`
- `config.dns.ipv6 = false`
- `AND,((NETWORK,UDP),(DST-PORT,443)),REJECT`（封堵 QUIC）

若需进一步阻止任何 IPv6 目标回落直连，可在自定义规则尾部（`MATCH` 之前）追加：

```yaml
- IP-CIDR6,::/0,REJECT,no-resolve
```

---

## 三、第二层：三平台关闭本机公网 IPv6（含一键回滚）

先用 `node scripts/claude-defender.mjs audit` 确认当前是否检测到公网 IPv6。若存在，按系统操作：

### Windows（管理员 PowerShell）

```powershell
# 查看当前启用的网卡名称
Get-NetAdapter | Where-Object Status -eq 'Up' | Select-Object Name, InterfaceDescription

# 禁用指定网卡的 IPv6（将 "WLAN" / "Ethernet" 替换为你的实际网卡名）
Disable-NetAdapterBinding -Name "WLAN" -ComponentID ms_tcpip6

# ── 一键回滚 ──
Enable-NetAdapterBinding -Name "WLAN" -ComponentID ms_tcpip6
```

### macOS（终端）

```bash
# 查看当前网络服务名（如 "Wi-Fi"）
networksetup -listallnetworkservices

# 关闭 IPv6
sudo networksetup -setv6off "Wi-Fi"

# ── 一键回滚 ──
sudo networksetup -setv6automatic "Wi-Fi"
```

### Linux（Ubuntu / Debian）

```bash
# 临时关闭（重启失效，适合先验证）
sudo sysctl -w net.ipv6.conf.all.disable_ipv6=1
sudo sysctl -w net.ipv6.conf.default.disable_ipv6=1

# 永久关闭：写入 /etc/sysctl.d/99-claude-defender-ipv4.conf
printf "net.ipv6.conf.all.disable_ipv6 = 1\nnet.ipv6.conf.default.disable_ipv6 = 1\n" | sudo tee /etc/sysctl.d/99-claude-defender-ipv4.conf
sudo sysctl --system

# ── 一键回滚 ──
sudo rm -f /etc/sysctl.d/99-claude-defender-ipv4.conf
sudo sysctl -w net.ipv6.conf.all.disable_ipv6=0
sudo sysctl -w net.ipv6.conf.default.disable_ipv6=0
```

---

## 四、第三层：操作系统防火墙 Kill-Switch（防止进程绕过代理直连）

> **设计原则**：不要一上来锁死整台主力机导致微信/远程桌面/SSH 断联！优先采用 **「应用级拦截」**（仅拦截目标浏览器/Node 直连外网，只允许其访问 `127.0.0.1` 代理端口），仅在专用 VM / 专用主机上才启用「整机出站白名单」。

### 1. Windows 防火墙（推荐：针对指定进程或独立隔离 Chrome 阻断直连）

思路：阻止隔离环境或指定程序直接访问公网，只允许访问 `127.0.0.1`（本机 Clash 端口）。

```powershell
# 示例：阻止指定路径程序直接访问公网 IP（保留 127.0.0.1 本地回环通信）
# 请先将 $TargetExe 替换为实际路径（如专用 Claude/Node 二进制）
$RuleName = "ClaudeDefender-BlockDirect-Demo"
New-NetFirewallRule -DisplayName $RuleName `
  -Direction Outbound -Action Block -Program $TargetExe `
  -RemoteAddress 1.0.0.0-126.255.255.255,128.0.0.0-223.255.255.255

# ── 一键回滚（删除全部 ClaudeDefender 规则）──
Get-NetFirewallRule -DisplayName "ClaudeDefender-*" | Remove-NetFirewallRule
```

### 2. macOS PF（使用独立 Anchor，随时零残留撤销）

思路：在专用隔离机/VM 上通过独立 anchor（`com.claude-defender`）仅允许访问 `lo0`、局域网与上游代理服务器，绝不直接覆写系统 `/etc/pf.conf` 默认规则：

```bash
# 查看/一键清空该 anchor 规则（回滚）
sudo pfctl -a com.claude-defender -F all
```

### 3. Linux（VM / 专用隔离机 nftables 或 UFW Kill-Switch）

在路线 B（Linux VM）中，若客机仅通过宿主机网关 `192.168.122.1:7898` 出网，可用 UFW 快速实现硬隔离：

```bash
# 仅放行回环与宿主机指定代理端口，拒绝客机一切其他出站（请在确认 SSH/本地控制台可用后执行）
sudo ufw default deny outgoing
sudo ufw allow out on lo
sudo ufw allow out to 192.168.122.1 port 7898 proto tcp
sudo ufw enable

# ── 一键回滚 ──
sudo ufw default allow outgoing
```

---

## 五、全链路取证验收

执行完上述加固后，必须跑实测验证，不凭感觉下结论：

```bash
# 1. 检查本机 0 公网 IPv6 + 代理门禁通过
node scripts/claude-defender.mjs gate --proxy http://127.0.0.1:7898 --require-tz-match

# 2. 验证 IPv6 无法直连泄漏（预期应失败或超时，绝不能返回本机公网 IPv6）
curl -6 -m 3 https://api64.ipify.org

# 3. 验证隔离浏览器内 DNS / WebRTC / 出口 IP 与时区完全一致
node scripts/claude-defender.mjs browser --slot default --strict --auto-tz --url https://chrome.cloudflare-dns.com/cdn-cgi/trace
```
