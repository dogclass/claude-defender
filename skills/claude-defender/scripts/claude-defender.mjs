#!/usr/bin/env node
/**
 * claude-defender.mjs — Zero-dependency multi-account isolation & anti-ban CLI
 * Cross-platform: Windows / macOS / Linux (Node.js 18+)
 *
 * Subcommands:
 *   audit   [--ports 7898,7901,...] [--manifest <path>] [--json]
 *   probe   --proxy <url1,url2,...> [--json]
 *   gate    --proxy <url> [--peers <url1,url2>] [--require-tz-match] [--json]
 *   clash   --in <proxies.txt> [--out Script.js] [--start-port 7898] [--relay-group AI前置中转] [--save-manifest]
 *   slots   list | set --slot <name> --proxy <url> [--tz <IANA>] | remove --slot <name>
 *   harden  [--accounts default,2,3] [--browser] [--dry-run]
 *   browser --slot <name> [--proxy <url>] [--url https://claude.ai] [--tz <IANA>|--auto-tz] [--strict] [--data-dir <dir>]
 *   run     --slot <name> [--proxy <url>] [--tool claude|codex] [--tz <IANA>|--auto-tz] [--strict] [-- ...args]
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import tls from 'node:tls';
import http from 'node:http';
import https from 'node:https';
import crypto from 'node:crypto';
import readline from 'node:readline/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';

export const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);
export const RESTRICTED_COUNTRIES = new Set(['CN', 'HK', 'MO', 'RU', 'BY', 'IR', 'KP', 'CU', 'SY']);
export const RESERVED_LOCAL_PORTS = new Set([7897, 7899, 7900]);
export const DOH_TEMPLATE = 'https://chrome.cloudflare-dns.com/dns-query';
export const CLAUDE_PRIVACY_ENV = Object.freeze({
  DISABLE_TELEMETRY: '1',
  DISABLE_ERROR_REPORTING: '1',
  DISABLE_BUG_COMMAND: '1',
});

const COUNTRY_LANG_MAP = Object.freeze({
  US: 'en-US,en',
  GB: 'en-GB,en',
  UK: 'en-GB,en',
  CA: 'en-CA,en',
  AU: 'en-AU,en',
  NZ: 'en-NZ,en',
  IE: 'en-IE,en',
  SG: 'en-SG,en',
  JP: 'ja-JP,ja,en',
  KR: 'ko-KR,ko,en',
  DE: 'de-DE,de,en',
  FR: 'fr-FR,fr,en',
  NL: 'nl-NL,nl,en',
  TW: 'zh-TW,zh,en',
});

const IANA_TO_WIN_TZ = Object.freeze({
  'America/New_York': 'Eastern Standard Time',
  'America/Detroit': 'Eastern Standard Time',
  'America/Chicago': 'Central Standard Time',
  'America/Denver': 'Mountain Standard Time',
  'America/Phoenix': 'US Mountain Standard Time',
  'America/Los_Angeles': 'Pacific Standard Time',
  'America/Anchorage': 'Alaskan Standard Time',
  'Pacific/Honolulu': 'Hawaiian Standard Time',
  'Europe/London': 'GMT Standard Time',
  'Europe/Berlin': 'W. Europe Standard Time',
  'Europe/Paris': 'Romance Standard Time',
  'Europe/Amsterdam': 'W. Europe Standard Time',
  'Asia/Tokyo': 'Tokyo Standard Time',
  'Asia/Singapore': 'Singapore Standard Time',
  'Asia/Seoul': 'Korea Standard Time',
  'Australia/Sydney': 'AUS Eastern Standard Time',
});

function die(msg, code = 1) {
  console.error(`[claude-defender] ${msg}`);
  process.exit(code);
}

export function defaultManifestPath() {
  return path.join(os.homedir(), '.claude-defender', 'accounts.json');
}

export function readJsonSafe(file, fallback = null) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

export function writeJsonAtomic(file, obj, pretty = false) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(obj, null, pretty ? 2 : 0) + (pretty ? '\n' : ''), 'utf8');
  fs.renameSync(tmp, file);
  if (process.platform !== 'win32') {
    try { fs.chmodSync(file, 0o600); } catch { /* ignore */ }
  }
}

export function safeSlot(slot) {
  const s = String(slot || 'default').trim();
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,39}$/.test(s)) throw new Error(`账号名无效：${s}`);
  return s;
}

export function languageForCountry(countryCode, fallback = 'en-US,en') {
  const code = String(countryCode || '').trim().toUpperCase();
  return COUNTRY_LANG_MAP[code] || fallback;
}

export function timezoneHintFor(ianaTz) {
  if (!ianaTz) return '';
  if (process.platform === 'win32') {
    const winTz = IANA_TO_WIN_TZ[ianaTz];
    return winTz ? `tzutil /s "${winTz}"` : `在 Windows 设置中将时区对齐为 ${ianaTz}`;
  }
  if (process.platform === 'darwin') return `sudo systemsetup -settimezone "${ianaTz}"`;
  return `sudo timedatectl set-timezone "${ianaTz}"`;
}

export function getPublicIpv6List() {
  return Object.entries(os.networkInterfaces()).flatMap(([name, list]) =>
    (list || [])
      .filter((a) => a.family === 'IPv6' && !a.internal && !a.address.startsWith('fe80:') && !a.address.startsWith('fc') && !a.address.startsWith('fd'))
      .map((a) => ({ iface: name, prefix: `${a.address.slice(0, 12)}...` }))
  );
}

function defaultPortFor(protocol) {
  if (protocol === 'https:') return 443;
  if (protocol === 'socks5:' || protocol === 'socks5h:') return 1080;
  return 80;
}

export function parseProxyUrl(proxyUrl) {
  let u;
  try { u = new URL(String(proxyUrl || '').trim()); } catch { return null; }
  if (!['http:', 'https:', 'socks5:', 'socks5h:'].includes(u.protocol) || !u.hostname) return null;
  const port = Number(u.port) || defaultPortFor(u.protocol);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
  const isLoopback = LOOPBACK_HOSTS.has(u.hostname.toLowerCase());
  const hasAuth = Boolean(u.username || u.password);
  const hostPart = u.hostname.includes(':') ? `[${u.hostname}]` : u.hostname;
  const label = `${u.protocol.startsWith('socks') ? 'socks5://' : ''}${hostPart}:${port}`;
  return { url: u, protocol: u.protocol, host: u.hostname, port, isLoopback, hasAuth, label };
}

export function testTcp(proxyUrl, timeoutMs) {
  const info = parseProxyUrl(proxyUrl);
  if (!info) return Promise.resolve({ ok: false, error: '代理地址格式无效' });
  const limit = timeoutMs ?? (info.isLoopback ? 500 : 2500);
  const started = Date.now();
  return new Promise((resolve) => {
    let done = false;
    const sock = net.createConnection({ host: info.host, port: info.port });
    const finish = (ok, error = '') => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { sock.destroy(); } catch { /* ignore */ }
      resolve({ ok, host: info.host, port: info.port, label: info.label, latencyMs: Date.now() - started, error });
    };
    const timer = setTimeout(() => finish(false, `连接超时 >${limit}ms`), limit);
    sock.once('connect', () => finish(true));
    sock.once('error', (e) => finish(false, e.code || e.message));
  });
}

function connectSocks5(u, targetHost, targetPort, timeoutMs) {
  return new Promise((resolve, reject) => {
    const hasAuth = Boolean(u.username || u.password);
    const userBuf = Buffer.from(decodeURIComponent(u.username || ''), 'utf8');
    const passBuf = Buffer.from(decodeURIComponent(u.password || ''), 'utf8');
    const hostBuf = Buffer.from(targetHost, 'utf8');
    let settled = false, stage = 'greeting', buf = Buffer.alloc(0);
    const sock = net.createConnection({ host: u.hostname, port: Number(u.port) || 1080 });
    const cleanup = () => {
      clearTimeout(timer);
      sock.removeListener('data', onData);
      sock.removeListener('error', onErr);
      sock.removeListener('close', onClose);
    };
    const fail = (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      try { sock.destroy(); } catch { /* ignore */ }
      reject(err);
    };
    const sendConnect = () => {
      stage = 'connect';
      const req = Buffer.alloc(7 + hostBuf.length);
      req[0] = 0x05; req[1] = 0x01; req[2] = 0x00; req[3] = 0x03; req[4] = hostBuf.length;
      hostBuf.copy(req, 5);
      req.writeUInt16BE(targetPort, 5 + hostBuf.length);
      sock.write(req);
    };
    const onData = (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      while (!settled) {
        if (stage === 'greeting') {
          if (buf.length < 2) return;
          const ver = buf[0], method = buf[1]; buf = buf.subarray(2);
          if (ver !== 0x05) return fail(new Error('SOCKS5 协议版本错误'));
          if (method === 0x00) { sendConnect(); continue; }
          if (method === 0x02 && hasAuth) {
            stage = 'auth';
            const req = Buffer.alloc(3 + userBuf.length + passBuf.length);
            req[0] = 0x01; req[1] = userBuf.length; userBuf.copy(req, 2);
            req[2 + userBuf.length] = passBuf.length; passBuf.copy(req, 3 + userBuf.length);
            sock.write(req);
            continue;
          }
          return fail(new Error('SOCKS5 认证方式不支持'));
        }
        if (stage === 'auth') {
          if (buf.length < 2) return;
          const st = buf[1]; buf = buf.subarray(2);
          if (st !== 0x00) return fail(new Error('SOCKS5 账密认证失败'));
          sendConnect(); continue;
        }
        if (stage === 'connect') {
          if (buf.length < 4) return;
          if (buf[0] !== 0x05 || buf[1] !== 0x00) return fail(new Error('SOCKS5 建立隧道失败'));
          const atyp = buf[3];
          let need = 0;
          if (atyp === 0x01) need = 10;
          else if (atyp === 0x04) need = 22;
          else if (atyp === 0x03) { if (buf.length < 5) return; need = 7 + buf[4]; }
          else return fail(new Error('SOCKS5 未知地址类型'));
          if (buf.length < need) return;
          const left = buf.subarray(need);
          settled = true; cleanup();
          if (left.length) sock.unshift(left);
          return resolve(sock);
        }
      }
    };
    const onErr = (e) => fail(e);
    const onClose = () => fail(new Error('SOCKS5 代理提前断开'));
    const timer = setTimeout(() => fail(new Error('SOCKS5 握手超时')), timeoutMs);
    sock.on('data', onData); sock.once('error', onErr); sock.once('close', onClose);
    sock.once('connect', () => sock.write(Buffer.from(hasAuth ? [0x05, 0x02, 0x00, 0x02] : [0x05, 0x01, 0x00])));
  });
}

function connectHttp(u, targetHost, targetPort, timeoutMs) {
  return new Promise((resolve, reject) => {
    const headers = { Host: `${targetHost}:${targetPort}` };
    if (u.username || u.password) {
      headers['Proxy-Authorization'] = 'Basic ' + Buffer.from(`${decodeURIComponent(u.username)}:${decodeURIComponent(u.password)}`).toString('base64');
    }
    let settled = false;
    const mod = u.protocol === 'https:' ? https : http;
    const req = mod.request({
      host: u.hostname,
      port: Number(u.port) || defaultPortFor(u.protocol),
      method: 'CONNECT',
      path: `${targetHost}:${targetPort}`,
      headers,
    });
    const finish = (err, sock) => {
      if (settled) return;
      settled = true; clearTimeout(timer);
      if (err) { try { req.destroy(); } catch { /* ignore */ } reject(err); }
      else resolve(sock);
    };
    const timer = setTimeout(() => finish(new Error('HTTP CONNECT 超时')), timeoutMs);
    req.on('error', (e) => finish(e));
    req.on('connect', (res, sock, head) => {
      if (res.statusCode !== 200) {
        try { sock.destroy(); } catch { /* ignore */ }
        return finish(new Error(`HTTP CONNECT ${res.statusCode}`));
      }
      if (head?.length) sock.unshift(head);
      finish(null, sock);
    });
    req.end();
  });
}

function httpsGetViaProxy(proxyUrl, targetUrl, timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    const p = parseProxyUrl(proxyUrl);
    if (!p) return reject(new Error('代理地址格式无效'));
    const t = new URL(targetUrl);
    const host = t.hostname, port = Number(t.port) || 443;
    let settled = false, sock = null, req = null;
    const finish = (err, val) => {
      if (settled) return;
      settled = true; clearTimeout(timer);
      if (err) {
        try { req?.destroy(); } catch { /* ignore */ }
        try { sock?.destroy(); } catch { /* ignore */ }
        reject(err);
      } else {
        resolve(val);
      }
    };
    const timer = setTimeout(() => finish(new Error('探测超时')), timeoutMs);
    const open = p.protocol.startsWith('socks')
      ? connectSocks5(p.url, host, port, timeoutMs)
      : connectHttp(p.url, host, port, timeoutMs);
    open.then((s) => {
      if (settled) { try { s.destroy(); } catch { /* ignore */ } return; }
      sock = s;
      req = https.request({
        host, port, path: t.pathname + t.search, method: 'GET',
        headers: { Host: host, 'User-Agent': 'curl/8.7.1', Connection: 'close' },
        createConnection: () => tls.connect({ socket: s, servername: host, ALPNProtocols: ['http/1.1'] }),
      }, (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => finish(null, { status: res.statusCode || 0, text: Buffer.concat(chunks).toString('utf8') }));
        res.on('error', (e) => finish(e));
      });
      req.on('error', (e) => finish(e));
      req.end();
    }, (e) => finish(e));
  });
}

export async function probeProxy(proxyUrl) {
  const info = parseProxyUrl(proxyUrl);
  if (!info) return { ok: false, label: String(proxyUrl || ''), error: '代理地址格式无效' };
  const tcp = await testTcp(proxyUrl);
  if (!tcp.ok) return { ok: false, label: info.label, error: `离线（${tcp.error}）` };
  const t0 = Date.now();
  let ip = '', country = '', city = '', region = '', org = '', timezone = '', colo = '';
  try {
    const r = await httpsGetViaProxy(proxyUrl, 'https://ipinfo.io/json', 10000);
    if (r.status >= 200 && r.status < 300) {
      const j = JSON.parse(r.text);
      ip = j.ip || '';
      country = (j.country || '').toUpperCase();
      city = j.city || '';
      region = j.region || '';
      org = j.org || '';
      timezone = j.timezone || '';
    }
  } catch { /* fallback to cloudflare trace */ }
  try {
    const tr = await httpsGetViaProxy(proxyUrl, 'https://chrome.cloudflare-dns.com/cdn-cgi/trace', 8000);
    if (tr.status >= 200 && tr.status < 300) {
      const m = Object.fromEntries(tr.text.trim().split('\n').map((l) => l.split('=')));
      if (!ip) ip = m.ip || '';
      if (!country) country = (m.loc || '').toUpperCase();
      colo = m.colo || '';
    }
  } catch { /* optional trace */ }
  if (!ip) return { ok: false, label: info.label, latencyMs: Date.now() - t0, error: '无法解析出口 IP（证据不完整）' };
  const regionWarn = RESTRICTED_COUNTRIES.has(country) ? `受限地区 ${country}` : '';
  return {
    ok: true,
    label: info.label,
    ip,
    country,
    region,
    city,
    org,
    timezone,
    colo,
    latencyMs: Date.now() - t0,
    ...(regionWarn && { regionWarn }),
  };
}

/**
 * Evidence-gated Fail-Closed preflight check (inspired by Claude-Cage / Claude-Guardian):
 * Passes ONLY when proxy TCP is open, real exit IP resolves, country is supported,
 * zero IP collision with peers, and zero public IPv6 leak on host.
 */
export async function runGate(proxyUrl, { peers = [], requireTzMatch = false, probeFn = probeProxy, ipv6Fn = getPublicIpv6List } = {}) {
  const localTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const reasons = [];
  const warnings = [];
  let exitCode = 0;

  const ipv6 = ipv6Fn();
  if (ipv6.length > 0) {
    reasons.push(`检测到本机公网 IPv6（${ipv6.map((x) => `${x.iface}:${x.prefix}`).join(', ')}），存在绕过代理泄露真实位置风险`);
    exitCode = 1;
  }

  const target = await probeFn(proxyUrl);
  if (!target.ok) {
    reasons.push(`出口代理 ${target.label || proxyUrl} 未就绪或证据不完整：${target.error}`);
    return { ok: false, exitCode: 1, target, peers: [], localTz, ipv6, reasons, warnings };
  }

  if (target.regionWarn) {
    reasons.push(`出口 IP ${target.ip} 位于受限地区（${target.regionWarn}）`);
    exitCode = 1;
  }

  if (target.timezone && localTz && target.timezone !== localTz) {
    const msg = `时区偏差：本机 ${localTz} ≠ 出口 ${target.timezone}（建议 ${timezoneHintFor(target.timezone)}）`;
    if (requireTzMatch) {
      reasons.push(msg);
      exitCode = 1;
    } else {
      warnings.push(msg);
    }
  }

  const uniquePeers = [...new Set(peers.filter((p) => p && p !== proxyUrl))];
  const peerResults = uniquePeers.length ? await Promise.all(uniquePeers.map((u) => probeFn(u))) : [];
  const collided = peerResults.filter((p) => p.ok && p.ip && p.ip === target.ip);
  if (collided.length > 0) {
    reasons.push(`严重串号风险：当前代理与 ${collided.map((c) => c.label).join(' / ')} 共用同一个出口 IP (${target.ip})`);
    exitCode = 2;
  }

  return {
    ok: reasons.length === 0,
    exitCode: reasons.length === 0 ? 0 : exitCode || 1,
    target,
    peers: peerResults,
    localTz,
    ipv6,
    reasons,
    warnings,
  };
}

// ---------------------------------------------------------------- 1. manifest (accounts.json)
export function loadManifest(manifestFile = defaultManifestPath()) {
  const data = readJsonSafe(manifestFile, null);
  if (!data || typeof data !== 'object' || !data.slots || typeof data.slots !== 'object') {
    return { version: 1, slots: {} };
  }
  return { version: 1, slots: { ...data.slots } };
}

export function saveManifest(manifest, manifestFile = defaultManifestPath()) {
  writeJsonAtomic(manifestFile, { version: 1, updatedAt: new Date().toISOString(), slots: manifest.slots || {} }, true);
  return manifestFile;
}

// ---------------------------------------------------------------- 2. clash generator
export function parseProxyLine(rawLine) {
  const line = String(rawLine || '').trim();
  if (!line || line.startsWith('#') || line.startsWith('//')) return null;
  if (/^(?:https?|socks5h?):\/\//i.test(line)) {
    const u = new URL(line);
    const port = Number(u.port) || defaultPortFor(u.protocol);
    if (!u.hostname || !Number.isInteger(port) || port < 1 || port > 65535) throw new Error(`端口无效：${line.slice(0, 60)}`);
    return {
      type: u.protocol.toLowerCase().startsWith('socks') ? 'socks5' : 'http',
      server: u.hostname,
      port,
      username: decodeURIComponent(u.username || ''),
      password: decodeURIComponent(u.password || ''),
    };
  }
  let type = 'http', rest = line;
  const m = /^(http|socks5):/i.exec(rest);
  if (m) { type = m[1].toLowerCase(); rest = rest.slice(m[0].length); }
  const parts = rest.split(':');
  if (parts.length === 2 || parts.length >= 4) {
    const server = parts[0].trim(), port = Number(parts[1].trim());
    if (!server || !Number.isInteger(port) || port < 1 || port > 65535) throw new Error(`无法解析：${line.slice(0, 60)}`);
    return {
      type,
      server,
      port,
      username: parts.length >= 4 ? parts[2] : '',
      password: parts.length >= 4 ? parts.slice(3).join(':') : '',
    };
  }
  throw new Error(`不支持的代理格式：${line.slice(0, 60)}`);
}

export function allocatePorts(count, startPort = 7898) {
  const ports = [];
  let p = Number(startPort) || 7898;
  while (ports.length < count) {
    if (!RESERVED_LOCAL_PORTS.has(p)) ports.push(p);
    p++;
  }
  return ports;
}

export function generateClashScript(text, { startPort = 7898, relayGroup = 'AI前置中转' } = {}) {
  const parsed = String(text || '').split(/\r?\n/).map(parseProxyLine).filter(Boolean);
  if (!parsed.length) throw new Error('未解析到有效代理行（每行一条：http://账密@IP:端口、socks5://账密@IP:端口 或 IP:端口:账号:密码）');
  const ports = allocatePorts(parsed.length, startPort);
  const pool = parsed.map((p, i) => ({
    name: i === 0 ? 'Static-ISP' : `Static-ISP-${i + 1}`,
    ...p,
    localPort: ports[i],
  }));
  const script = `// 由 claude-defender 自动生成 — Clash Verge Rev / Mihomo 多账号防封全局扩展脚本
// 导入方法：Clash Verge Rev → 订阅 → 右键「全局扩展脚本」→ 粘贴保存 → 刷新订阅并重启核心
function main(config) {
  const RELAY_GROUP = ${JSON.stringify(relayGroup)};
  const RELAY_FALLBACK = "AI前置-自动故障转移";
  const ISP_GROUP = "AI-ISP-EXIT";
  const ISP_POOL = ${JSON.stringify(pool, null, 2)};

  // 1. 长连接防 ECONNRESET + Chrome TLS 指纹一致 + IPv4 优先
  config["keep-alive-idle"] = 15;
  config["keep-alive-interval"] = 15;
  config["tcp-concurrent"] = true;
  config["global-client-fingerprint"] = "chrome";
  config.ipv6 = false;
  if (config.tun && typeof config.tun === "object") config.tun.mtu = 1500;

  // 2. 域名嗅探（避免纯 IP 逃逸分流）
  config.sniffer = Object.assign({}, config.sniffer || {}, {
    enable: true,
    "override-destination": true,
    sniff: { TLS: { ports: [443, 8443] }, HTTP: { ports: [80, "8080-8880"] } },
  });

  // 3. 防中国/香港 DNS 泄露（海外走 1.1.1.1 / 8.8.8.8 DoH，机场域名与国内直连走国内 DoH）
  const prevDns = (config.dns && typeof config.dns === "object") ? config.dns : {};
  const prevPolicy = (prevDns["nameserver-policy"] && typeof prevDns["nameserver-policy"] === "object") ? prevDns["nameserver-policy"] : {};
  config.dns = Object.assign({}, prevDns, {
    enable: true,
    ipv6: false,
    "enhanced-mode": "fake-ip",
    "respect-rules": true,
    "default-nameserver": ["223.5.5.5", "119.29.29.29"],
    "proxy-server-nameserver": ["https://dns.alidns.com/dns-query", "https://doh.pub/dns-query"],
    "direct-nameserver": ["https://dns.alidns.com/dns-query", "https://doh.pub/dns-query"],
    nameserver: ["https://1.1.1.1/dns-query", "https://8.8.8.8/dns-query"],
    "nameserver-policy": Object.assign({}, prevPolicy, {
      "geosite:cn,private": ["https://dns.alidns.com/dns-query", "https://doh.pub/dns-query"],
    }),
  });

  if (!Array.isArray(config.proxies)) config.proxies = [];
  if (!Array.isArray(config["proxy-groups"])) config["proxy-groups"] = [];
  if (!Array.isArray(config.rules)) config.rules = [];

  const ispNames = new Set(ISP_POOL.map((p) => p.name));
  const candidates = config.proxies
    .map((p) => p && p.name)
    .filter((n) => n && !ispNames.has(n) && !/剩余|流量|到期|官网|重置|套餐|过期|直连|DIRECT/i.test(n));
  const preferred = candidates.filter((n) => /美国|US|日本|JP|新加坡|SG|台湾|TW/i.test(n));
  const relayNodes = preferred.length ? preferred : (candidates.length ? candidates : ["DIRECT"]);

  // 4. 链式拨号注册多条静态 ISP 节点
  config.proxies = config.proxies.filter((p) => p && !ispNames.has(p.name));
  for (const item of ISP_POOL) {
    const node = { name: item.name, type: item.type, server: item.server, port: item.port, udp: true, "dialer-proxy": RELAY_GROUP };
    if (item.username) node.username = item.username;
    if (item.password) node.password = item.password;
    config.proxies.push(node);
  }

  // 5. 自动故障转移前置组 + 出口选择组
  const managedGroups = new Set([ISP_GROUP, RELAY_GROUP, RELAY_FALLBACK]);
  config["proxy-groups"] = config["proxy-groups"].filter((g) => g && !managedGroups.has(g.name));
  config["proxy-groups"].unshift(
    { name: ISP_GROUP, type: "select", proxies: ISP_POOL.map((p) => p.name) },
    { name: RELAY_GROUP, type: "select", proxies: [RELAY_FALLBACK, ...relayNodes] },
    { name: RELAY_FALLBACK, type: "fallback", proxies: relayNodes, url: "https://cp.cloudflare.com/generate_204", interval: 180, timeout: 3000 }
  );

  // 6. 为每个账号分配独立本机监听端口（1 账号 = 1 本地端口 = 1 静态 ISP）
  const managedPorts = new Set(ISP_POOL.map((p) => p.localPort));
  const prevListeners = Array.isArray(config.listeners) ? config.listeners : [];
  config.listeners = [
    ...prevListeners.filter((l) => l && !managedPorts.has(l.port)),
    ...ISP_POOL.map((item) => ({ name: "ai-slot-" + item.localPort, type: "mixed", port: item.localPort, listen: "127.0.0.1", proxy: item.name, udp: true })),
  ];

  // 7. 兜底规则：封堵 UDP 443 (QUIC) + 海外 DoH + AI 与风控/人机校验域走静态出口
  const extraRules = [
    "DOMAIN,localhost,DIRECT",
    "IP-CIDR,127.0.0.0/8,DIRECT,no-resolve",
    "IP-CIDR6,::1/128,DIRECT,no-resolve",
    "AND,((NETWORK,UDP),(DST-PORT,443)),REJECT",
    "DOMAIN-SUFFIX,cloudflare-dns.com," + ISP_GROUP,
    "DOMAIN-SUFFIX,one.one.one.one," + ISP_GROUP,
    "DOMAIN-SUFFIX,dns.google," + ISP_GROUP,
    "IP-CIDR,1.1.1.1/32," + ISP_GROUP + ",no-resolve",
    "IP-CIDR,1.0.0.1/32," + ISP_GROUP + ",no-resolve",
    "IP-CIDR,8.8.8.8/32," + ISP_GROUP + ",no-resolve",
    "IP-CIDR,8.8.4.4/32," + ISP_GROUP + ",no-resolve",
    "DOMAIN-SUFFIX,anthropic.com," + ISP_GROUP,
    "DOMAIN-SUFFIX,claude.ai," + ISP_GROUP,
    "DOMAIN-SUFFIX,claude.com," + ISP_GROUP,
    "DOMAIN-SUFFIX,claudeusercontent.com," + ISP_GROUP,
    "DOMAIN-SUFFIX,openai.com," + ISP_GROUP,
    "DOMAIN-SUFFIX,chatgpt.com," + ISP_GROUP,
    "DOMAIN-SUFFIX,oaistatic.com," + ISP_GROUP,
    "DOMAIN-SUFFIX,oaiusercontent.com," + ISP_GROUP,
    "DOMAIN-SUFFIX,challenges.cloudflare.com," + ISP_GROUP,
    "DOMAIN-SUFFIX,cloudflare-ech.com," + ISP_GROUP,
    "DOMAIN-SUFFIX,cloudflare.com," + ISP_GROUP,
    "DOMAIN-SUFFIX,fpjs.io," + ISP_GROUP,
    "DOMAIN-SUFFIX,fingerprint.com," + ISP_GROUP,
    "DOMAIN-SUFFIX,segment.com," + ISP_GROUP,
    "DOMAIN-SUFFIX,browser-intake-datadoghq.com," + ISP_GROUP,
    "DOMAIN-SUFFIX,prodregistryv2.org," + ISP_GROUP,
    "DOMAIN-SUFFIX,beyondwickedmapping.org," + ISP_GROUP,
    "DOMAIN-SUFFIX,appleid.apple.com," + ISP_GROUP,
    "DOMAIN-SUFFIX,appleid.cdn-apple.com," + ISP_GROUP,
    "DOMAIN-SUFFIX,ipinfo.io," + ISP_GROUP,
    "DOMAIN-SUFFIX,ipify.org," + ISP_GROUP,
  ];
  const ruleSet = new Set(extraRules);
  const restRules = config.rules.filter((r) => !ruleSet.has(r) && r !== "IP-CIDR6,::/0,REJECT,no-resolve");
  const matchIdx = restRules.findIndex((r) => /^MATCH,/i.test(String(r)));
  if (matchIdx >= 0) restRules.splice(matchIdx, 0, "IP-CIDR6,::/0,REJECT,no-resolve");
  else restRules.push("IP-CIDR6,::/0,REJECT,no-resolve");
  config.rules = [...extraRules, ...restRules];
  return config;
}
`;
  return {
    script,
    mappings: pool.map((p, i) => ({
      slot: i === 0 ? 'default' : String(i + 1),
      name: p.name,
      localUrl: `http://127.0.0.1:${p.localPort}`,
      type: p.type,
      host: p.server,
      port: p.port,
    })),
  };
}

// ---------------------------------------------------------------- 3. browser profile & launcher
function findChrome() {
  const candidates = [];
  if (process.platform === 'win32') {
    const pf = process.env.ProgramFiles || 'C:\\Program Files';
    const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
    const localApp = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    candidates.push(
      path.join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(pf86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(localApp, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    );
  } else if (process.platform === 'darwin') {
    candidates.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium');
  } else {
    for (const d of (process.env.PATH || '').split(path.delimiter).filter(Boolean)) {
      for (const n of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']) candidates.push(path.join(d, n));
    }
  }
  return candidates.find((p) => fs.statSync(p, { throwIfNoEntry: false })?.isFile()) || '';
}

export function listBrowserProfileDirs(userDataDir) {
  if (!fs.existsSync(userDataDir)) return [path.join(userDataDir, 'Default')];
  const dirs = [];
  for (const e of fs.readdirSync(userDataDir, { withFileTypes: true })) {
    if (!e.isDirectory()) continue;
    if (e.name === 'Default' || /^Profile \d+$/.test(e.name)) dirs.push(path.join(userDataDir, e.name));
  }
  return dirs.length ? dirs : [path.join(userDataDir, 'Default')];
}

export function hardenChromeProfileDir(userDataDir, { acceptLanguages = '', allProfiles = false, backup = false } = {}) {
  const targets = allProfiles ? listBrowserProfileDirs(userDataDir) : [path.join(userDataDir, 'Default')];
  fs.mkdirSync(userDataDir, { recursive: true });
  const lsFile = path.join(userDataDir, 'Local State');
  if (backup && fs.existsSync(lsFile)) fs.copyFileSync(lsFile, `${lsFile}.bak-${Date.now()}`);
  const ls = readJsonSafe(lsFile, {}) || {};
  ls.dns_over_https = { mode: 'secure', templates: DOH_TEMPLATE };
  writeJsonAtomic(lsFile, ls);

  const updatedProfiles = [];
  for (const profDir of targets) {
    fs.mkdirSync(profDir, { recursive: true });
    const prFile = path.join(profDir, 'Preferences');
    if (backup && fs.existsSync(prFile)) fs.copyFileSync(prFile, `${prFile}.bak-${Date.now()}`);
    const pr = readJsonSafe(prFile, {}) || {};
    pr.webrtc = { ...(pr.webrtc || {}), ip_handling_policy: 'disable_non_proxied_udp', multiple_routes_enabled: false };
    pr.net = { ...(pr.net || {}), network_prediction_options: 2 };
    pr.dns_prefetching = { ...(pr.dns_prefetching || {}), enabled: false };
    if (acceptLanguages) {
      pr.intl = { ...(pr.intl || {}), accept_languages: acceptLanguages };
    } else {
      pr.intl = { ...(pr.intl || {}), accept_languages: pr.intl?.accept_languages || 'en-US,en' };
    }
    writeJsonAtomic(prFile, pr);
    updatedProfiles.push(path.basename(profDir));
  }
  return { localState: lsFile, profiles: updatedProfiles };
}

function getBrowserRoots() {
  const home = os.homedir();
  if (process.platform === 'win32') {
    const localApp = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
    return [
      { name: 'Chrome', proc: 'chrome', root: path.join(localApp, 'Google', 'Chrome', 'User Data') },
      { name: 'Edge', proc: 'msedge', root: path.join(localApp, 'Microsoft', 'Edge', 'User Data') },
    ];
  }
  if (process.platform === 'darwin') {
    const appSup = path.join(home, 'Library', 'Application Support');
    return [
      { name: 'Chrome', proc: 'Google Chrome', root: path.join(appSup, 'Google', 'Chrome') },
      { name: 'Edge', proc: 'Microsoft Edge', root: path.join(appSup, 'Microsoft Edge') },
    ];
  }
  const cfg = path.join(home, '.config');
  return [
    { name: 'Chrome', proc: 'chrome', root: path.join(cfg, 'google-chrome') },
    { name: 'Chromium', proc: 'chromium', root: path.join(cfg, 'chromium') },
  ];
}

// ---------------------------------------------------------------- 4. Claude account discovery & hardening
export function discoverClaudeSlots(homeDir = os.homedir()) {
  const out = [];
  if (fs.existsSync(path.join(homeDir, '.claude'))) {
    out.push({ slot: 'default', dir: path.join(homeDir, '.claude'), json: path.join(homeDir, '.claude.json') });
  }
  if (fs.existsSync(homeDir)) {
    for (const e of fs.readdirSync(homeDir, { withFileTypes: true })) {
      if (!e.isDirectory() || !e.name.startsWith('.claude-')) continue;
      const slot = e.name.slice(8);
      if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,39}$/.test(slot)) continue;
      const dir = path.join(homeDir, e.name);
      out.push({ slot, dir, json: path.join(dir, '.claude.json') });
    }
  }
  return out;
}

export function hardenClaudeSettings(dir, dryRun = false) {
  const file = path.join(dir, 'settings.json');
  const prev = readJsonSafe(file, {}) || {};
  const prevEnv = (prev.env && typeof prev.env === 'object') ? prev.env : {};
  const nextEnv = { ...prevEnv };
  let changed = false;
  for (const [k, v] of Object.entries(CLAUDE_PRIVACY_ENV)) {
    if (nextEnv[k] === undefined) { nextEnv[k] = v; changed = true; }
  }
  if (!changed) return { file, status: 'already-hardened' };
  if (dryRun) return { file, status: 'would-update' };
  if (fs.existsSync(file)) fs.copyFileSync(file, `${file}.bak-${Date.now()}`);
  writeJsonAtomic(file, { ...prev, env: nextEnv }, true);
  return { file, status: 'updated' };
}

function isProcessRunning(name) {
  if (process.platform === 'win32') {
    const r = spawnSync('tasklist', ['/FI', `IMAGENAME eq ${name}.exe`], { encoding: 'utf8', windowsHide: true });
    return (r.stdout || '').toLowerCase().includes(`${name.toLowerCase()}.exe`);
  }
  const r = spawnSync('pgrep', ['-x', name], { encoding: 'utf8' });
  return r.status === 0;
}

function detectClaudeDesktopInstalled() {
  const home = os.homedir();
  if (process.platform === 'win32') {
    const localApp = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
    return fs.existsSync(path.join(localApp, 'AnthropicClaude')) || fs.existsSync(path.join(home, 'AppData', 'Roaming', 'Claude'));
  }
  if (process.platform === 'darwin') return fs.existsSync('/Applications/Claude.app');
  return false;
}

export function computeRiskVerdict(findings) {
  const blocks = findings.filter((f) => f.level === 'BLOCK');
  const warns = findings.filter((f) => f.level === 'WARN');
  const verdict = blocks.length > 0 ? 'BLOCK' : (warns.length > 0 ? 'WARN' : 'PASS');
  const score = Math.max(0, 100 - blocks.length * 30 - warns.length * 10);
  return { verdict, score, blockCount: blocks.length, warnCount: warns.length };
}

// ---------------------------------------------------------------- CLI dispatch
export function parseArgs(argv) {
  const cmd = argv[0] || 'help';
  const flags = {}, rest = [];
  let afterDash = false;
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    if (afterDash) { rest.push(a); continue; }
    if (a === '--') { afterDash = true; continue; }
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('--')) { flags[k] = next; i++; }
      else flags[k] = true;
    } else {
      rest.push(a);
    }
  }
  return { cmd, flags, rest };
}

async function cmdAudit(flags) {
  const asJson = Boolean(flags.json);
  const hash8 = (v) => v ? crypto.createHash('sha256').update(String(v)).digest('hex').slice(0, 8) : '-';
  const findings = [];
  const nextActions = [];

  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const locale = Intl.DateTimeFormat().resolvedOptions().locale;
  const pubV6 = getPublicIpv6List();
  if (pubV6.length) {
    findings.push({ level: 'BLOCK', area: 'ipv6', message: `检测到公网 IPv6 (${pubV6.map((x) => `${x.iface}:${x.prefix}`).join(', ')})，存在绕过代理泄露真实地址风险` });
    nextActions.push('运行 `node claude-defender.mjs killswitch-plan` 查看禁用网卡公网 IPv6 与回滚命令');
  }

  // Ambient shell env conflict check
  if (process.env.ANTHROPIC_BASE_URL) {
    findings.push({ level: 'WARN', area: 'shell-env', message: '当前终端存在环境变量 ANTHROPIC_BASE_URL，确认是否为可信渠道（使用 run 子命令启动会自动隔离清洗）' });
  }
  const ambProxy = process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy || '';
  if (ambProxy) {
    const parsedAmb = parseProxyUrl(ambProxy);
    if (parsedAmb?.hasAuth) {
      findings.push({ level: 'WARN', area: 'shell-env', message: '当前终端环境变量代理包含明文账密，建议通过 Clash 本地回环端口转发避免暴露凭据' });
    }
  }

  // Claude accounts
  const slots = discoverClaudeSlots();
  const seenUid = new Map();
  const accountReport = [];
  for (const s of slots) {
    const cj = readJsonSafe(s.json, null);
    const sj = readJsonSafe(path.join(s.dir, 'settings.json'), null);
    const uid = hash8(cj?.userID);
    if (uid !== '-') seenUid.set(uid, [...(seenUid.get(uid) || []), s.slot]);
    const env = sj?.env || {};
    const telOff = env.DISABLE_TELEMETRY === '1' && env.DISABLE_ERROR_REPORTING === '1' && env.DISABLE_BUG_COMMAND === '1';
    const loggedIn = Boolean(cj?.oauthAccount || fs.existsSync(path.join(s.dir, '.credentials.json')));
    const customBase = Boolean(env.ANTHROPIC_BASE_URL);
    if (!telOff) {
      findings.push({ level: 'WARN', area: 'telemetry', message: `账号 [${s.slot}] 未关闭遥测环境变量` });
      nextActions.push('运行 `node claude-defender.mjs harden` 关闭所有账号目录的遥测与错误上报');
    }
    if (customBase) {
      findings.push({ level: 'WARN', area: 'relay', message: `账号 [${s.slot}] 配置了自定义 ANTHROPIC_BASE_URL，确认是否为可信渠道` });
    }
    accountReport.push({ slot: s.slot, loggedIn, userIdHash: uid, telemetryDisabled: telOff, customBaseUrl: customBase });
  }
  for (const [uid, list] of seenUid.entries()) {
    if (list.length > 1) {
      findings.push({ level: 'BLOCK', area: 'account-linkage', message: `账号 ${list.join(' / ')} 共用同一个 userID (${uid})，存在复制配置导致同设备串号风险` });
      nextActions.push(`请勿直接复制 .claude.json；清理重复账号目录并通过独立 IP 重新 OAuth 登录`);
    }
  }

  // Claude Desktop warning for multi-account users
  const desktopInstalled = detectClaudeDesktopInstalled();
  if (desktopInstalled && slots.length > 1) {
    findings.push({ level: 'WARN', area: 'desktop-app', message: '检测到本机存在 Claude Desktop 目录且已配置多账号；桌面端单实例共享出口 IP，多账号建议仅使用隔离 Chrome + 隔离 CLI' });
  }

  // Browser DoH & WebRTC audit
  const browserReport = [];
  for (const b of getBrowserRoots()) {
    const lsFile = path.join(b.root, 'Local State');
    if (!fs.existsSync(lsFile)) continue;
    const doh = readJsonSafe(lsFile, {})?.dns_over_https;
    const dohOk = doh?.mode === 'secure' && Boolean(doh?.templates);
    const profDirs = listBrowserProfileDirs(b.root);
    const unhardenedWebrtc = [];
    for (const pd of profDirs) {
      const pr = readJsonSafe(path.join(pd, 'Preferences'), {});
      if (pr?.webrtc?.ip_handling_policy !== 'disable_non_proxied_udp') unhardenedWebrtc.push(path.basename(pd));
    }
    if (!dohOk) {
      findings.push({ level: 'WARN', area: 'browser-doh', message: `${b.name} 未开启安全 DoH，可能触发本机运营商 DNS 泄露` });
      nextActions.push('关闭浏览器后运行 `node claude-defender.mjs harden --browser` 加固 DoH 与 WebRTC');
    }
    if (unhardenedWebrtc.length) {
      findings.push({ level: 'WARN', area: 'browser-webrtc', message: `${b.name} 以下 Profile 未禁用非代理 WebRTC UDP：${unhardenedWebrtc.join(', ')}` });
    }
    browserReport.push({ name: b.name, dohSecure: dohOk, dohTemplate: doh?.templates || '', profilesChecked: profDirs.length, unhardenedWebrtc });
  }

  // Proxy port / manifest probes
  const manifestPath = flags.manifest || defaultManifestPath();
  const manifest = loadManifest(manifestPath);
  const probeUrls = [];
  if (flags.ports) {
    for (const raw of String(flags.ports).split(',').map((p) => p.trim()).filter(Boolean)) {
      probeUrls.push({ slot: raw, url: /^\d+$/.test(raw) ? `http://127.0.0.1:${raw}` : raw });
    }
  } else if (Object.keys(manifest.slots).length > 0) {
    for (const [slot, cfg] of Object.entries(manifest.slots)) {
      if (cfg?.proxy) probeUrls.push({ slot, url: cfg.proxy });
    }
  }

  const probeReport = [];
  if (probeUrls.length) {
    const results = await Promise.all(probeUrls.map(async (item) => ({ slot: item.slot, ...(await probeProxy(item.url)) })));
    const byIp = new Map();
    for (const r of results) {
      if (r.ok && r.ip) byIp.set(r.ip, [...(byIp.get(r.ip) || []), `${r.slot}(${r.label})`]);
    }
    for (const r of results) {
      if (!r.ok) {
        findings.push({ level: 'BLOCK', area: 'proxy', message: `代理 [${r.slot}] ${r.label} 探测失败：${r.error}` });
      } else {
        if (r.regionWarn) findings.push({ level: 'BLOCK', area: 'proxy-region', message: `代理 [${r.slot}] 出口 ${r.ip} 位于 ${r.regionWarn}` });
        if (r.timezone && r.timezone !== tz) {
          findings.push({ level: 'WARN', area: 'timezone', message: `代理 [${r.slot}] 出口时区 ${r.timezone} 与本机 ${tz} 不一致（建议 ${timezoneHintFor(r.timezone)}）` });
        }
      }
      probeReport.push(r);
    }
    for (const [ip, list] of byIp.entries()) {
      if (list.length > 1) {
        findings.push({ level: 'BLOCK', area: 'ip-collision', message: `严重串号风险：${list.join(' / ')} 共用同一个出口 IP (${ip})` });
      }
    }
  }

  const summary = computeRiskVerdict(findings);
  const uniqueActions = [...new Set(nextActions)];
  const report = {
    verdict: summary.verdict,
    score: summary.score,
    system: { platform: process.platform, timezone: tz, locale, publicIpv6: pubV6, claudeDesktopDetected: desktopInstalled },
    accounts: accountReport,
    browsers: browserReport,
    proxies: probeReport,
    findings,
    nextActions: uniqueActions,
  };

  if (asJson) {
    console.log(JSON.stringify(report, null, 2));
    if (summary.verdict === 'BLOCK') process.exitCode = 1;
    return;
  }

  if (flags.html) {
    const outPath = typeof flags.html === 'string'
      ? path.resolve(flags.html)
      : path.join(os.homedir(), '.claude-defender', 'audit-report.html');
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, renderAuditHtml(report), 'utf8');
    console.log(`✅ 已生成可视化 HTML 体检报告：${outPath}`);
    if (flags.open) openFileInBrowser(outPath);
  }

  console.log(`=== 体检结论：${summary.verdict}（安全分 ${summary.score}/100 | 阻断项 ${summary.blockCount} | 警告项 ${summary.warnCount}）===`);
  console.log('\n[1] 系统时区 / 语言 / 公网 IPv6');
  console.log(`  时区: ${tz}  |  语言: ${locale}`);
  console.log(`  公网 IPv6: ${pubV6.length ? '❌ 存在 (' + pubV6.map((x) => `${x.iface}:${x.prefix}`).join(', ') + ')' : '✅ 无泄露'}`);
  if (desktopInstalled) console.log('  Claude Desktop: ⚠ 已检测到本地目录（多账号场景请避免混用桌面端）');

  console.log('\n[2] Claude 账号目录隔离 & 防遥测');
  if (!accountReport.length) console.log('  （未发现 ~/.claude* 目录）');
  for (const a of accountReport) {
    console.log(`  [${a.slot}] 登录态=${a.loggedIn ? '有' : '无'}  userID=${a.userIdHash}  关遥测=${a.telemetryDisabled ? '✅' : '⚠ 未关闭'}  自定义接口=${a.customBaseUrl ? '⚠ 是' : '否'}`);
  }

  console.log('\n[3] 浏览器安全 DNS (DoH) & WebRTC');
  if (!browserReport.length) console.log('  （未发现主流浏览器配置目录）');
  for (const b of browserReport) {
    console.log(`  ${b.name}: DoH=${b.dohSecure ? '✅ secure' : '⚠ 未开启'}  WebRTC=${b.unhardenedWebrtc.length ? '⚠ ' + b.unhardenedWebrtc.join(',') + ' 未加固' : `✅ 全部 ${b.profilesChecked} 个配置已加固`}`);
  }

  if (probeReport.length) {
    console.log('\n[4] 独立代理出口 IP & 时区实测');
    for (const r of probeReport) {
      if (!r.ok) console.log(`  ❌ [${r.slot}] ${r.label} → ${r.error}`);
      else console.log(`  ✅ [${r.slot}] ${r.label} → ${r.country || '??'} · ${r.ip}${r.timezone ? ' · TZ:' + r.timezone : ''}${r.colo ? ' · CF:' + r.colo : ''}${r.org ? ' · ' + r.org : ''} (${r.latencyMs}ms)${r.regionWarn ? ' ⚠ ' + r.regionWarn : ''}`);
    }
  }

  if (findings.length) {
    console.log('\n[风险项]');
    for (const f of findings) console.log(`  ${f.level === 'BLOCK' ? '❌' : '⚠'} [${f.area}] ${f.message}`);
  }
  if (uniqueActions.length) {
    console.log('\n[建议操作]');
    for (const act of uniqueActions) console.log(`  → ${act}`);
  }
  if (summary.verdict === 'BLOCK') process.exitCode = 1;
}

async function cmdProbe(flags) {
  const raw = String(flags.proxy || '').trim();
  if (!raw) die('请提供 --proxy <url1,url2,...>，例如 --proxy http://127.0.0.1:7898,http://127.0.0.1:7901');
  const urls = raw.split(',').map((s) => s.trim()).filter(Boolean);
  const results = await Promise.all(urls.map((u) => probeProxy(u)));
  const localTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const byIp = new Map();
  for (const r of results) {
    if (r.ok && r.ip) byIp.set(r.ip, [...(byIp.get(r.ip) || []), r.label]);
  }
  const hasDup = [...byIp.values()].some((l) => l.length > 1);
  if (flags.json) {
    console.log(JSON.stringify({ localTz, hasCollision: hasDup, results }, null, 2));
    if (hasDup) process.exitCode = 2;
    return;
  }
  for (const r of results) {
    if (!r.ok) {
      console.log(`  ❌ ${r.label} → ${r.error}`);
    } else {
      const dup = (byIp.get(r.ip) || []).length > 1 ? ` ⚠ 共用 IP (${byIp.get(r.ip).join(' / ')})` : '';
      const warn = r.regionWarn ? ` ⚠ ${r.regionWarn}` : '';
      const tzDiff = r.timezone && r.timezone !== localTz ? ` ⚠ 时区偏差(${r.timezone}≠${localTz})` : '';
      console.log(`  ✅ ${r.label} → ${r.country || '??'} · ${r.ip}${r.timezone ? ' · TZ:' + r.timezone : ''}${r.colo ? ' · CF:' + r.colo : ''}${r.org ? ' · ' + r.org : ''} (${r.latencyMs}ms)${dup}${warn}${tzDiff}`);
    }
  }
  if (hasDup) process.exitCode = 2;
}

async function cmdGate(flags) {
  const proxy = String(flags.proxy || '').trim();
  if (!proxy) die('请提供 --proxy <url>，例如 --proxy http://127.0.0.1:7901');
  const peers = flags.peers ? String(flags.peers).split(',').map((s) => s.trim()).filter(Boolean) : [];
  const res = await runGate(proxy, { peers, requireTzMatch: Boolean(flags['require-tz-match']) });
  if (flags.json) {
    console.log(JSON.stringify(res, null, 2));
    process.exitCode = res.exitCode;
    return;
  }
  if (res.ok) {
    const t = res.target;
    console.log(`✅ GATE PASS | ${t.label} → ${t.country || '??'} · ${t.ip}${t.timezone ? ' · TZ:' + t.timezone : ''}${t.colo ? ' · CF:' + t.colo : ''} (${t.latencyMs}ms)`);
    for (const w of res.warnings) console.log(`  ⚠ ${w}`);
  } else {
    console.error('❌ GATE BLOCKED（证据不足或存在高风险，已拒绝放行）：');
    for (const r of res.reasons) console.error(`  - ${r}`);
    process.exitCode = res.exitCode;
  }
}

function cmdClash(flags) {
  const text = flags.in ? fs.readFileSync(flags.in, 'utf8') : fs.readFileSync(0, 'utf8');
  let generated;
  try {
    generated = generateClashScript(text, {
      startPort: Number(flags['start-port']) || 7898,
      relayGroup: flags['relay-group'] || 'AI前置中转',
    });
  } catch (e) {
    die(e.message);
  }
  const { script, mappings } = generated;
  if (flags['save-manifest']) {
    const mfPath = flags.manifest || defaultManifestPath();
    const mf = loadManifest(mfPath);
    for (const m of mappings) mf.slots[m.slot] = { ...(mf.slots[m.slot] || {}), proxy: m.localUrl };
    saveManifest(mf, mfPath);
    if (flags.out) console.log(`✅ 已写入本地账号端口清单：${mfPath}`);
  }
  if (flags.out) {
    fs.writeFileSync(flags.out, script, 'utf8');
    console.log(`✅ 已生成 Clash Verge 扩展脚本：${flags.out}`);
    console.log('端口映射（已脱敏，不含上游密码）：');
    for (const m of mappings) console.log(`  账号 ${m.slot} → ${m.localUrl} (${m.type} ${m.host}:${m.port})`);
  } else {
    process.stdout.write(script);
  }
}

function cmdSlots(flags, rest) {
  const action = rest[0] || 'list';
  const mfPath = flags.manifest || defaultManifestPath();
  const mf = loadManifest(mfPath);
  if (action === 'list') {
    const entries = Object.entries(mf.slots);
    if (flags.json) { console.log(JSON.stringify(mf, null, 2)); return; }
    if (!entries.length) { console.log(`（清单为空：${mfPath}）`); return; }
    console.log(`账号端口清单（${mfPath}）：`);
    for (const [slot, cfg] of entries) {
      console.log(`  [${slot}] proxy=${cfg.proxy || '-'}${cfg.tz ? '  tz=' + cfg.tz : ''}`);
    }
    return;
  }
  if (action === 'set') {
    const slot = safeSlot(flags.slot);
    const proxy = String(flags.proxy || '').trim();
    if (!parseProxyUrl(proxy)) die('请提供合法的 --proxy <url>，例如 http://127.0.0.1:7901');
    mf.slots[slot] = { proxy, ...(flags.tz ? { tz: String(flags.tz).trim() } : {}) };
    saveManifest(mf, mfPath);
    console.log(`✅ 已绑定账号 [${slot}] → ${proxy}`);
    return;
  }
  if (action === 'remove') {
    const slot = safeSlot(flags.slot);
    delete mf.slots[slot];
    saveManifest(mf, mfPath);
    console.log(`✅ 已移除账号 [${slot}] 绑定`);
    return;
  }
  die(`未知 slots 子操作：${action}（支持 list / set / remove）`);
}

function cmdHarden(flags) {
  const dryRun = Boolean(flags['dry-run']);
  const filter = flags.accounts ? new Set(String(flags.accounts).split(',').map((s) => s.trim()).filter(Boolean)) : null;
  const slots = discoverClaudeSlots().filter((s) => !filter || filter.has(s.slot));
  console.log(`=== Claude 账号防遥测加固${dryRun ? '（预演）' : ''} ===`);
  if (!slots.length) console.log('  （未找到匹配的 ~/.claude* 目录）');
  for (const s of slots) {
    const r = hardenClaudeSettings(s.dir, dryRun);
    console.log(`  [${s.slot}] ${r.status} → ${r.file}`);
  }
  if (flags.browser) {
    console.log(`\n=== 浏览器安全 DoH & WebRTC 全配置加固${dryRun ? '（预演）' : ''} ===`);
    for (const b of getBrowserRoots()) {
      const lsFile = path.join(b.root, 'Local State');
      if (!fs.existsSync(lsFile)) continue;
      if (isProcessRunning(b.proc)) {
        console.log(`  ⚠ 跳过 ${b.name}：进程正在运行，请先彻底关闭后再执行 --browser`);
        continue;
      }
      const profiles = listBrowserProfileDirs(b.root).map((p) => path.basename(p));
      if (dryRun) {
        console.log(`  [${b.name}] would-update → ${b.root} (${profiles.join(', ')})`);
        continue;
      }
      const res = hardenChromeProfileDir(b.root, { allProfiles: true, backup: true });
      console.log(`  ✅ 已加固 ${b.name}（安全 DoH + WebRTC + 禁预取 | 配置：${res.profiles.join(', ')}）`);
    }
  }
}

export function findProjectSlot(startDir = process.cwd()) {
  let dir = path.resolve(startDir);
  for (let depth = 0; depth < 32; depth++) {
    const candidate = path.join(dir, '.claude-slot');
    if (fs.statSync(candidate, { throwIfNoEntry: false })?.isFile()) {
      const firstLine = fs.readFileSync(candidate, 'utf8')
        .split(/\r?\n/)
        .map((l) => l.trim())
        .find((l) => l && !l.startsWith('#'));
      if (firstLine) return { slot: safeSlot(firstLine), file: candidate };
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

function resolveEffectiveSlot(flags) {
  if (flags.slot) return { slot: safeSlot(flags.slot), source: 'flag' };
  const auto = findProjectSlot(flags.cwd || process.cwd());
  if (auto) return { slot: auto.slot, source: auto.file };
  return { slot: 'default', source: 'default' };
}

function resolveSlotProxyAndPeers(slot, explicitProxy, manifestPath) {
  const mf = loadManifest(manifestPath);
  const entry = mf.slots[slot] || {};
  const proxy = String(explicitProxy || entry.proxy || '').trim();
  const peers = Object.entries(mf.slots)
    .filter(([k, v]) => k !== slot && v?.proxy)
    .map(([, v]) => v.proxy);
  return { proxy, peers, savedTz: entry.tz || '' };
}

async function cmdBrowser(flags) {
  const resolved = resolveEffectiveSlot(flags);
  const slot = resolved.slot;
  if (resolved.source !== 'flag' && resolved.source !== 'default') {
    console.log(`[claude-defender] 命中目录绑定 ${resolved.source} → 账号 [${slot}]`);
  }
  const { proxy, peers, savedTz } = resolveSlotProxyAndPeers(slot, flags.proxy, flags.manifest || defaultManifestPath());
  const url = String(flags.url || 'https://claude.ai').trim();
  let pInfo = null, detectedTz = String(flags.tz || savedTz || '').trim(), acceptLang = '';

  if (proxy) {
    pInfo = parseProxyUrl(proxy);
    if (!pInfo) die('代理地址格式无效');
    if (pInfo.hasAuth) die('Chrome --proxy-server 不支持直接带账密，请先用 clash 子命令映射到本地端口（如 http://127.0.0.1:7901）');
    if (flags.strict || flags['auto-tz']) {
      const gate = await runGate(proxy, { peers });
      if (!gate.ok) die(`Fail-Closed 门禁拦截：\n  - ${gate.reasons.join('\n  - ')}`);
      if (flags['auto-tz'] && !detectedTz && gate.target.timezone) detectedTz = gate.target.timezone;
      if (gate.target.country) acceptLang = languageForCountry(gate.target.country);
      for (const w of gate.warnings) console.warn(`[claude-defender] ⚠ ${w}`);
    } else {
      const tcp = await testTcp(proxy);
      if (!tcp.ok) die(`Fail-Closed 拦截：账号 ${slot} 专属代理 ${pInfo.label} 未就绪（${tcp.error}），已拒绝打开浏览器以防泄漏 IP`);
    }
  }

  const chrome = findChrome();
  if (!chrome) die('未检测到 Google Chrome，请先安装 Chrome');
  const baseDir = flags['data-dir'] || path.join(os.homedir(), '.claude-defender', 'profiles');
  const userDataDir = path.join(baseDir, `claude-${slot}`);
  hardenChromeProfileDir(userDataDir, { acceptLanguages: acceptLang || 'en-US,en' });

  const env = { ...process.env };
  if (detectedTz) env.TZ = detectedTz;
  const args = [
    `--user-data-dir=${userDataDir}`,
    ...(proxy ? [
      `--proxy-server=${proxy}`,
      '--proxy-bypass-list=localhost;127.0.0.1;::1',
      ...(pInfo?.isLoopback ? ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1, EXCLUDE localhost'] : []),
    ] : []),
    ...(acceptLang ? [`--lang=${acceptLang.split(',')[0]}`] : []),
    '--no-first-run',
    '--no-default-browser-check',
    url,
  ];
  const child = spawn(chrome, args, { detached: true, stdio: 'ignore', env });
  child.unref();
  console.log(`✅ 已打开隔离 Chrome 窗口 | 账号: ${slot} | 代理: ${pInfo ? pInfo.label : '未指定'}${detectedTz ? ' | TZ: ' + detectedTz : ''}${acceptLang ? ' | 语言: ' + acceptLang : ''} | 目录: ${userDataDir}`);
}

async function cmdRun(flags, rest) {
  const tool = String(flags.tool || 'claude').toLowerCase();
  if (!['claude', 'codex'].includes(tool)) die('--tool 仅支持 claude 或 codex');
  const resolved = resolveEffectiveSlot(flags);
  const slot = resolved.slot;
  if (resolved.source !== 'flag' && resolved.source !== 'default') {
    console.log(`[claude-defender] 命中目录绑定 ${resolved.source} → 账号 [${slot}]`);
  }
  const { proxy, peers, savedTz } = resolveSlotProxyAndPeers(slot, flags.proxy, flags.manifest || defaultManifestPath());
  if (!proxy) die(`账号 [${slot}] 未绑定代理：请传 --proxy <url> 或先用 slots set 写入清单（Fail-Closed 模式）`);

  let detectedTz = String(flags.tz || savedTz || '').trim();
  if (flags.strict || flags['auto-tz']) {
    const gate = await runGate(proxy, { peers });
    if (!gate.ok) die(`Fail-Closed 门禁拦截：\n  - ${gate.reasons.join('\n  - ')}`);
    if (flags['auto-tz'] && !detectedTz && gate.target.timezone) detectedTz = gate.target.timezone;
    for (const w of gate.warnings) console.warn(`[claude-defender] ⚠ ${w}`);
  } else {
    const tcp = await testTcp(proxy);
    if (!tcp.ok) die(`Fail-Closed 拦截：账号 ${slot} 专属代理 ${tcp.label || proxy} 未就绪（${tcp.error}），已拒绝启动以防泄漏 IP`);
  }

  const env = { ...process.env };
  for (const k of Object.keys(env)) {
    if (/^(?:http_proxy|https_proxy|all_proxy|ANTHROPIC_|CLAUDECODE$|CLAUDE_CONFIG_DIR$|CODEX_HOME$|OPENAI_API_KEY$|CODEX_API_KEY$)/i.test(k)) delete env[k];
  }
  for (const k of ['HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY']) env[k] = env[k.toLowerCase()] = proxy;
  env.NO_PROXY = env.no_proxy = 'localhost,127.0.0.1,::1';
  if (detectedTz) env.TZ = detectedTz;

  const home = os.homedir();
  if (tool === 'claude') {
    const dir = slot === 'default' ? path.join(home, '.claude') : path.join(home, `.claude-${slot}`);
    fs.mkdirSync(dir, { recursive: true });
    env.CLAUDE_CONFIG_DIR = dir;
    Object.assign(env, CLAUDE_PRIVACY_ENV);
  } else {
    const dir = slot === 'default' ? path.join(home, '.codex') : path.join(home, `.codex-${slot}`);
    fs.mkdirSync(dir, { recursive: true });
    env.CODEX_HOME = dir;
  }

  const bin = rest[0] === tool ? rest[0] : tool;
  const args = rest[0] === tool ? rest.slice(1) : rest;
  const child = spawn(bin, args, { stdio: 'inherit', env, shell: process.platform === 'win32' });
  child.on('exit', (code) => process.exit(code ?? 0));
  child.on('error', (e) => die(`启动 ${bin} 失败：${e.message}`));
}

// ---------------------------------------------------------------- 5. slot cleanup (safe reversible archive) & killswitch plan
export function cleanupSlot(slotInput, { homeDir = os.homedir(), manifestPath = path.join(homeDir, '.claude-defender', 'accounts.json'), apply = false, allowDefault = false } = {}) {
  const slot = safeSlot(slotInput);
  if (slot === 'default' && !allowDefault) {
    throw new Error('为防误删主账号，清理 default 槽位必须显式附加 --allow-default');
  }
  const claudeDir = slot === 'default' ? path.join(homeDir, '.claude') : path.join(homeDir, `.claude-${slot}`);
  const claudeJson = slot === 'default' ? path.join(homeDir, '.claude.json') : null;
  const profileDir = path.join(homeDir, '.claude-defender', 'profiles', `claude-${slot}`);
  const mf = loadManifest(manifestPath);
  const hasManifest = Boolean(mf.slots[slot]);

  const targets = [];
  if (fs.existsSync(claudeDir)) targets.push({ kind: 'claude-dir', path: claudeDir });
  if (claudeJson && fs.existsSync(claudeJson)) targets.push({ kind: 'claude-json', path: claudeJson });
  if (fs.existsSync(profileDir)) targets.push({ kind: 'chrome-profile', path: profileDir });

  if (!apply) {
    return { mode: 'dry-run', slot, targets, hasManifest, archiveDir: null };
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const archiveDir = path.join(homeDir, '.claude-defender', 'archive', `${slot}-${stamp}`);
  if (targets.length) {
    fs.mkdirSync(archiveDir, { recursive: true });
    for (const t of targets) {
      const dest = path.join(archiveDir, `${t.kind}-${path.basename(t.path)}`);
      fs.renameSync(t.path, dest);
    }
  }
  if (hasManifest) {
    delete mf.slots[slot];
    saveManifest(mf, manifestPath);
  }
  return { mode: 'applied', slot, targets, hasManifest, archiveDir: targets.length ? archiveDir : null };
}

export function buildKillswitchPlan({ platform = process.platform, proxyPort = 7898 } = {}) {
  const port = Number(proxyPort) || 7898;
  const p = String(platform).toLowerCase();
  if (p === 'win' || p === 'win32' || p === 'windows') {
    return {
      platform: 'windows',
      tier: 'Tier 2 (需管理员权限与用户明确确认，本命令仅只读输出)',
      disableIpv6: [
        'Get-NetAdapter | Where-Object Status -eq "Up" | Select-Object Name',
        'Disable-NetAdapterBinding -Name "<网卡名>" -ComponentID ms_tcpip6',
      ],
      rollbackIpv6: ['Enable-NetAdapterBinding -Name "<网卡名>" -ComponentID ms_tcpip6'],
      killswitch: [
        '# 仅阻断指定可执行文件直连公网（保留 127.0.0.1 本地代理端口通信）',
        'New-NetFirewallRule -DisplayName "ClaudeDefender-BlockDirect" -Direction Outbound -Action Block -Program "<目标程序绝对路径>" -RemoteAddress 1.0.0.0-126.255.255.255,128.0.0.0-223.255.255.255',
      ],
      rollbackKillswitch: ['Get-NetFirewallRule -DisplayName "ClaudeDefender-*" | Remove-NetFirewallRule'],
      verify: [`node claude-defender.mjs gate --proxy http://127.0.0.1:${port} --require-tz-match`],
    };
  }
  if (p === 'mac' || p === 'darwin' || p === 'macos') {
    return {
      platform: 'macos',
      tier: 'Tier 2 (需 sudo 与用户明确确认，本命令仅只读输出)',
      disableIpv6: [
        'networksetup -listallnetworkservices',
        'sudo networksetup -setv6off "Wi-Fi"',
      ],
      rollbackIpv6: ['sudo networksetup -setv6automatic "Wi-Fi"'],
      killswitch: [
        '# 在独立 PF anchor 中管理规则，不覆写 /etc/pf.conf 默认配置',
        'sudo pfctl -a com.claude-defender -sr',
      ],
      rollbackKillswitch: ['sudo pfctl -a com.claude-defender -F all'],
      verify: [`node claude-defender.mjs gate --proxy http://127.0.0.1:${port} --require-tz-match`],
    };
  }
  return {
    platform: 'linux',
    tier: 'Tier 2 (需 sudo 与用户明确确认，本命令仅只读输出；适用 Linux 主机 / VM / VPS)',
    disableIpv6: [
      'printf "net.ipv6.conf.all.disable_ipv6 = 1\\nnet.ipv6.conf.default.disable_ipv6 = 1\\n" | sudo tee /etc/sysctl.d/99-claude-defender-ipv4.conf',
      'sudo sysctl --system',
    ],
    rollbackIpv6: [
      'sudo rm -f /etc/sysctl.d/99-claude-defender-ipv4.conf',
      'sudo sysctl -w net.ipv6.conf.all.disable_ipv6=0 net.ipv6.conf.default.disable_ipv6=0',
    ],
    killswitch: [
      '# 适用于轻量 Linux VM：仅放行回环与宿主机/本地代理端口，拦截其他出站直连',
      'sudo ufw default deny outgoing',
      'sudo ufw allow out on lo',
      `sudo ufw allow out to 127.0.0.1 port ${port} proto tcp`,
      'sudo ufw enable',
    ],
    rollbackKillswitch: ['sudo ufw default allow outgoing'],
    verify: [`node claude-defender.mjs gate --proxy http://127.0.0.1:${port} --require-tz-match`],
  };
}

function cmdCleanup(flags) {
  if (!flags.slot) die('请指定 --slot <账号名>，例如 --slot 2（默认只读预演，加 --apply 才会执行归档清理）');
  const apply = Boolean(flags.apply) && !Boolean(flags['dry-run']);
  const res = cleanupSlot(flags.slot, {
    manifestPath: flags.manifest || defaultManifestPath(),
    apply,
    allowDefault: Boolean(flags['allow-default']),
  });
  if (flags.json) { console.log(JSON.stringify(res, null, 2)); return; }
  console.log(`=== 废弃槽位痕迹清理 [${res.slot}]（${res.mode === 'applied' ? '已执行可逆归档' : '只读预演，未修改磁盘'}）===`);
  if (!res.targets.length && !res.hasManifest) {
    console.log('  未发现该槽位的本地配置目录、隔离浏览器目录或清单条目。');
    return;
  }
  for (const t of res.targets) console.log(`  - [${t.kind}] ${t.path}`);
  if (res.hasManifest) console.log('  - [manifest] accounts.json 中的槽位代理绑定');
  if (res.mode === 'applied') {
    if (res.archiveDir) console.log(`✅ 已安全归档至（可随时恢复）：${res.archiveDir}`);
    console.log('提醒：如该账号曾触发风控，请同步手动清理系统凭据管理器（Windows 凭据管理器 / macOS Keychain）并更换全新静态住宅 ISP。');
  } else {
    console.log('确认无误后附加 --apply 执行可逆归档清理（所有文件会移入 ~/.claude-defender/archive/，不会直接永久删除）。');
  }
}

function cmdKillswitchPlan(flags) {
  const plan = buildKillswitchPlan({ platform: flags.os || process.platform, proxyPort: flags['proxy-port'] || 7898 });
  if (flags.json) { console.log(JSON.stringify(plan, null, 2)); return; }
  console.log(`=== 全机 IPv4-Only 与防火墙 Kill-Switch 方案（${plan.platform}）===`);
  console.log(`权限等级：${plan.tier}\n`);
  console.log('[1] 禁用公网 IPv6：');
  for (const l of plan.disableIpv6) console.log(`  ${l}`);
  console.log('[1-回滚] 恢复 IPv6：');
  for (const l of plan.rollbackIpv6) console.log(`  ${l}`);
  console.log('\n[2] 防火墙防直连 Kill-Switch：');
  for (const l of plan.killswitch) console.log(`  ${l}`);
  console.log('[2-回滚] 撤销防火墙规则：');
  for (const l of plan.rollbackKillswitch) console.log(`  ${l}`);
  console.log('\n[3] 实测验收：');
  for (const l of plan.verify) console.log(`  ${l}`);
}

// ---------------------------------------------------------------- 6. shell shortcuts & interactive wizard
const SHELL_MARK_START = '# >>> claude-defender >>>';
const SHELL_MARK_END = '# <<< claude-defender <<<';

export function buildShellSnippet({ shell = 'bash', scriptPath = '', slots = ['default', '2'] } = {}) {
  const cli = scriptPath || fileURLToPath(import.meta.url);
  const slotList = slots.length ? slots : ['default', '2'];
  const s = String(shell).toLowerCase();
  if (s === 'pwsh' || s === 'powershell') {
    const escaped = cli.replace(/'/g, "''");
    const lines = [
      SHELL_MARK_START,
      `$script:ClaudeDefenderCli = '${escaped}'`,
    ];
    for (const slot of slotList) {
      const fn = slot === 'default' ? 'claude1' : (/^\d+$/.test(slot) ? `claude${slot}` : `claude-${slot}`);
      lines.push(`function ${fn} { node $script:ClaudeDefenderCli run --slot ${slot} --strict --auto-tz --tool claude -- @args }`);
    }
    lines.push(
      `function claude-auto { node $script:ClaudeDefenderCli run --strict --auto-tz --tool claude -- @args }`,
      `function claude-web { param([string]$Slot = '') if ($Slot) { node $script:ClaudeDefenderCli browser --slot $Slot --strict --auto-tz } else { node $script:ClaudeDefenderCli browser --strict --auto-tz } }`,
      `function claude-audit { node $script:ClaudeDefenderCli audit @args }`,
      `function claude-gate { param([string]$Proxy = 'http://127.0.0.1:7898') node $script:ClaudeDefenderCli gate --proxy $Proxy @args }`,
      SHELL_MARK_END,
    );
    return lines.join('\n') + '\n';
  }
  const escaped = cli.replace(/'/g, "'\\''");
  const lines = [
    SHELL_MARK_START,
    `export CLAUDE_DEFENDER_CLI='${escaped}'`,
  ];
  for (const slot of slotList) {
    const fn = slot === 'default' ? 'claude1' : (/^\d+$/.test(slot) ? `claude${slot}` : `claude-${slot}`);
    lines.push(`alias ${fn}='node "$CLAUDE_DEFENDER_CLI" run --slot ${slot} --strict --auto-tz --tool claude --'`);
  }
  lines.push(
    `alias claude-auto='node "$CLAUDE_DEFENDER_CLI" run --strict --auto-tz --tool claude --'`,
    `claude-web() { if [ -n "\${1:-}" ]; then node "$CLAUDE_DEFENDER_CLI" browser --slot "$1" --strict --auto-tz; else node "$CLAUDE_DEFENDER_CLI" browser --strict --auto-tz; fi; }`,
    `alias claude-audit='node "$CLAUDE_DEFENDER_CLI" audit'`,
    `claude-gate() { node "$CLAUDE_DEFENDER_CLI" gate --proxy "\${1:-http://127.0.0.1:7898}"; }`,
    SHELL_MARK_END,
  );
  return lines.join('\n') + '\n';
}

export function installShellBlock(profileFile, blockText) {
  fs.mkdirSync(path.dirname(profileFile), { recursive: true });
  let prev = '';
  if (fs.existsSync(profileFile)) {
    prev = fs.readFileSync(profileFile, 'utf8');
    fs.copyFileSync(profileFile, `${profileFile}.bak-${Date.now()}`);
  }
  const re = new RegExp(`${SHELL_MARK_START}[\\s\\S]*?${SHELL_MARK_END}\\r?\\n?`, 'g');
  const cleaned = prev.replace(re, '').trimEnd();
  const next = cleaned ? `${cleaned}\n\n${blockText}` : blockText;
  fs.writeFileSync(profileFile, next, 'utf8');
  return profileFile;
}

function defaultShellProfilePath(shell) {
  const home = os.homedir();
  const s = String(shell).toLowerCase();
  if (s === 'pwsh' || s === 'powershell') {
    const docs = path.join(home, 'Documents');
    const ps7 = path.join(docs, 'PowerShell', 'Microsoft.PowerShell_profile.ps1');
    const ps5 = path.join(docs, 'WindowsPowerShell', 'Microsoft.PowerShell_profile.ps1');
    return fs.existsSync(path.dirname(ps7)) ? ps7 : ps5;
  }
  if (s === 'zsh') return path.join(home, '.zshrc');
  return path.join(home, '.bashrc');
}

function cmdShellInit(flags) {
  const defaultSh = process.platform === 'win32' ? 'pwsh' : ((process.env.SHELL || '').includes('zsh') ? 'zsh' : 'bash');
  const shell = String(flags.shell || defaultSh).toLowerCase();
  const mf = loadManifest(flags.manifest || defaultManifestPath());
  const mfSlots = Object.keys(mf.slots);
  const slots = flags.slots
    ? String(flags.slots).split(',').map((s) => safeSlot(s)).filter(Boolean)
    : (mfSlots.length ? mfSlots : ['default', '2']);
  const snippet = buildShellSnippet({ shell, scriptPath: flags['script-path'] || '', slots });
  if (!flags.apply) {
    process.stdout.write(snippet);
    return;
  }
  const target = flags.profile || defaultShellProfilePath(shell);
  installShellBlock(target, snippet);
  console.log(`✅ 已幂等写入快捷命令到：${target}`);
  console.log(`可用快捷命令：${slots.map((s) => s === 'default' ? 'claude1' : (/^\d+$/.test(s) ? `claude${s}` : `claude-${s}`)).join(' / ')} / claude-web / claude-audit / claude-gate`);
  console.log(shell.startsWith('p') ? `请重新打开终端或运行：. "${target}"` : `请重新打开终端或运行：source "${target}"`);
}

async function cmdWizard() {
  if (!process.stdin.isTTY) {
    die('wizard 为交互式向导，请在终端中直接运行：node scripts/claude-defender.mjs wizard');
  }
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const ask = async (q, def = '') => {
    const ans = (await rl.question(def ? `${q} [默认: ${def}]: ` : `${q}: `)).trim();
    return ans || def;
  };
  try {
    console.log('\n============================================================');
    console.log('  🛡️  Claude Defender 新手一键适配向导（零依赖跨平台）');
    console.log('============================================================\n');
    console.log('先为你执行 1 秒本机环境快速体检（只读，不改任何文件）...\n');
    await cmdAudit({});

    console.log('\n请选择你打算使用的隔离模式：');
    console.log('  [1] 路线 A：本机多槽位强隔离（推荐大多数人，Clash 独立端口 + 隔离 Chrome + 快捷命令）');
    console.log('  [2] 路线 B：轻量化虚拟机 / Cage 模式（生成 Linux 客机一键部署 & 克隆防撞命令）');
    console.log('  [3] 路线 C：海外独立 VPS / 远端开发机（生成 Ubuntu VPS 一键装配 & SSH 保活配置）\n');

    const mode = await ask('请输入模式编号 (1 / 2 / 3)', '1');

    if (mode === '1') {
      console.log('\n--- 🅰️ 路线 A：本机多槽位一键装配 ---');
      console.log('请逐行粘贴你的静态住宅 ISP 代理（支持 http://账密@IP:端口 / socks5://... / IP:端口:账号:密码）。');
      console.log('每行一条，全部粘贴完后【直接回车（空行）】结束；如果暂时还没有 ISP，直接回车跳过此步：\n');
      const lines = [];
      while (true) {
        const line = (await rl.question(`  静态 ISP #${lines.length + 1} (留空结束): `)).trim();
        if (!line) break;
        try {
          parseProxyLine(line);
          lines.push(line);
        } catch (e) {
          console.log(`  ⚠ 格式有误（${e.message}），请重新输入该行`);
        }
      }

      if (lines.length) {
        const startPort = Number(await ask('本地起始端口（自动跳过 7897/7899/7900）', '7898')) || 7898;
        const outFile = await ask('Clash Verge 全局扩展脚本输出路径', path.join(os.homedir(), '.claude-defender', 'Script.js'));
        fs.mkdirSync(path.dirname(outFile), { recursive: true });
        const { script, mappings } = generateClashScript(lines.join('\n'), { startPort });
        fs.writeFileSync(outFile, script, 'utf8');
        const mf = loadManifest();
        for (const m of mappings) mf.slots[m.slot] = { ...(mf.slots[m.slot] || {}), proxy: m.localUrl };
        saveManifest(mf);
        console.log(`\n✅ 已生成 Clash 全局扩展脚本：${outFile}`);
        console.log(`✅ 已保存本地槽位清单：${defaultManifestPath()}`);
        for (const m of mappings) console.log(`   账号 [${m.slot}] → ${m.localUrl}`);
        console.log('\n👉 下一步：打开 Clash Verge Rev → 订阅 → 右键「全局扩展脚本」→ 粘贴上述 Script.js → 保存并重启核心。');
      }

      const doHarden = (await ask('\n是否立即加固本机所有 ~/.claude* 目录关闭遥测（自动备份）？(y/n)', 'y')).toLowerCase();
      if (doHarden === 'y' || doHarden === 'yes') cmdHarden({});

      const doShell = (await ask('是否自动向终端配置文件写入 claude1 / claude2 / claude-web 快捷命令？(y/n)', 'y')).toLowerCase();
      if (doShell === 'y' || doShell === 'yes') cmdShellInit({ apply: true });

      console.log('\n🎉 路线 A 装配完成！重启 Clash 核心后，运行 `claude-audit` 或 `claude-web 2` 即可开始使用。');
    } else if (mode === '2') {
      console.log('\n--- 🅱️ 路线 B：轻量化虚拟机 / Cage 模式一键指引 ---');
      const netMode = await ask('客机出网方式：(1) 宿主机 Clash 单端口透传  (2) 客机内部自管代理', '1');
      const gwProxy = netMode === '1'
        ? await ask('宿主机给该客机分配的代理地址（例 http://192.168.122.1:7898）', 'http://192.168.122.1:7898')
        : 'http://127.0.0.1:7898';
      const tz = await ask('目标出口时区（IANA 格式）', 'America/New_York');
      console.log('\n✅ 在你的 Ubuntu / Debian 虚拟机内执行以下一行命令即可完成全自动装配（先加 --dry-run 可预览）：\n');
      console.log(`  git clone https://github.com/dogclass/claude-defender.git && cd claude-defender`);
      console.log(`  sudo bash install/vm-bootstrap.sh --proxy "${gwProxy}" --tz "${tz}"${netMode === '1' ? ' --enable-killswitch' : ''}`);
      console.log('\n💡 如果你克隆了第 2、3 台虚拟机用于多账号，克隆后务必在客机内先跑一次防撞重置：');
      console.log('  sudo bash install/vm-reset-identity.sh --hostname dev-slot-2');
      console.log('  （并在宿主机虚拟化软件里为该客机网卡点击「重新生成 MAC 地址」）\n');
    } else if (mode === '3') {
      console.log('\n--- 🅲 路线 C：海外独立 VPS 一键装配指引 ---');
      const vpsType = await ask('VPS 类型：(1) 原生双 ISP / 静态住宅 VPS  (2) 常规云主机 + 外挂静态住宅 ISP', '1');
      const host = await ask('VPS 地址或域名（仅用于生成本地 SSH 保活示例，不会上传）', '<你的VPS公网IP>');
      const user = await ask('SSH 登录用户名', 'ubuntu');
      const tz = await ask('目标出口时区（留空则由脚本按 IP 自动识别）', '');
      const extraFlag = vpsType === '2'
        ? ` --mode isp --proxy "${await ask('外挂静态 ISP 地址（例 http://127.0.0.1:7898 或 socks5://...）', 'http://127.0.0.1:7898')}"`
        : ' --mode native';
      console.log('\n✅ 第 1 步：登录 VPS 后执行以下一键装配命令（自动装 Node/tmux、补 4G Swap 防 OOM、禁 IPv6、对齐时区）：\n');
      console.log(`  git clone https://github.com/dogclass/claude-defender.git && cd claude-defender`);
      console.log(`  sudo bash install/vps-bootstrap.sh${extraFlag}${tz ? ` --tz "${tz}"` : ''} --enable-ufw`);
      console.log('\n✅ 第 2 步：将以下片段加入本机 ~/.ssh/config，配合 VS Code Remote-SSH 防断连：\n');
      console.log(`Host claude-vps\n  HostName ${host}\n  User ${user}\n  ServerAliveInterval 30\n  ServerAliveCountMax 4\n`);
    } else {
      console.log('未识别的模式编号，已退出向导。');
    }
  } finally {
    rl.close();
  }
}

// ---------------------------------------------------------------- 7. HTML dashboard, SessionStart hook & zero-Clash SSH tunnel
function escHtml(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function openFileInBrowser(filePath) {
  try {
    if (process.platform === 'win32') {
      spawn('cmd', ['/c', 'start', '', filePath], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    } else if (process.platform === 'darwin') {
      spawn('open', [filePath], { detached: true, stdio: 'ignore' }).unref();
    } else {
      spawn('xdg-open', [filePath], { detached: true, stdio: 'ignore' }).unref();
    }
  } catch { /* optional auto-open */ }
}

export function renderAuditHtml(report) {
  const verdict = report.verdict || 'WARN';
  const score = Number(report.score ?? 0);
  const accent = verdict === 'PASS' ? '#10B981' : (verdict === 'WARN' ? '#F59E0B' : '#EF4444');
  const radius = 52;
  const circ = 2 * Math.PI * radius;
  const dashOffset = (circ * (1 - Math.max(0, Math.min(100, score)) / 100)).toFixed(1);
  const ts = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';

  const accountRows = (report.accounts || []).length
    ? report.accounts.map((a) => `<tr>
        <td><code>${escHtml(a.slot)}</code></td>
        <td>${a.loggedIn ? '<span class="pill ok">已登录</span>' : '<span class="pill muted">未登录</span>'}</td>
        <td><code>${escHtml(a.userIdHash)}</code></td>
        <td>${a.telemetryDisabled ? '<span class="pill ok">已关闭</span>' : '<span class="pill warn">未关闭</span>'}</td>
        <td>${a.customBaseUrl ? '<span class="pill warn">自定义</span>' : '<span class="pill ok">官方</span>'}</td>
      </tr>`).join('')
    : '<tr><td colspan="5" class="muted">未发现 ~/.claude* 目录</td></tr>';

  const browserRows = (report.browsers || []).length
    ? report.browsers.map((b) => `<tr>
        <td><b>${escHtml(b.name)}</b></td>
        <td>${b.dohSecure ? '<span class="pill ok">Secure DoH</span>' : '<span class="pill warn">未开启</span>'}</td>
        <td>${(b.unhardenedWebrtc || []).length === 0 ? `<span class="pill ok">全部 ${escHtml(b.profilesChecked)} 个配置已加固</span>` : `<span class="pill warn">未加固: ${escHtml(b.unhardenedWebrtc.join(', '))}</span>`}</td>
      </tr>`).join('')
    : '<tr><td colspan="3" class="muted">未发现主流浏览器配置</td></tr>';

  const proxyRows = (report.proxies || []).length
    ? report.proxies.map((p) => {
        if (!p.ok) {
          return `<tr><td><code>${escHtml(p.slot)}</code></td><td><code>${escHtml(p.label)}</code></td><td colspan="4"><span class="pill bad">离线 / 失败：${escHtml(p.error)}</span></td></tr>`;
        }
        return `<tr>
          <td><code>${escHtml(p.slot)}</code></td>
          <td><code>${escHtml(p.label)}</code></td>
          <td>${p.regionWarn ? `<span class="pill bad">${escHtml(p.regionWarn)}</span>` : `<span class="pill ok">${escHtml(p.country || '??')}</span>`} <code>${escHtml(p.ip)}</code></td>
          <td><code>${escHtml(p.timezone || '-')}</code></td>
          <td><code>${escHtml(p.colo || '-')}</code></td>
          <td>${escHtml(p.latencyMs)}ms</td>
        </tr>`;
      }).join('')
    : '<tr><td colspan="6" class="muted">未传入 --ports 且本地清单暂无代理配置</td></tr>';

  const findingItems = (report.findings || []).length
    ? report.findings.map((f) => `<li class="finding ${f.level === 'BLOCK' ? 'bad' : 'warn'}"><b>[${escHtml(f.level)} · ${escHtml(f.area)}]</b> ${escHtml(f.message)}</li>`).join('')
    : '<li class="finding ok"><b>[PASS]</b> 未检测到风险项，当前多账号防封环境状态优秀！</li>';

  const actionItems = (report.nextActions || []).length
    ? `<ul>${report.nextActions.map((a) => `<li>${escHtml(a)}</li>`).join('')}</ul>`
    : '<p class="muted">无需额外修复动作。</p>';

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Claude Defender · 安全体检报告 (${escHtml(verdict)} ${score}/100)</title>
<style>
  :root { --bg:#0B1020; --card:#121A30; --border:#233154; --text:#E5ECFF; --muted:#94A3B8; --accent:${accent}; --coral:#E8956B; }
  * { box-sizing:border-box; }
  body { margin:0; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif; background:radial-gradient(circle at 15% 10%,#172546 0%,#0B1020 55%); color:var(--text); padding:28px 18px; }
  .wrap { max-width:980px; margin:0 auto; }
  .hero { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:20px; background:linear-gradient(135deg,rgba(24,36,68,.92),rgba(15,23,42,.95)); border:1px solid var(--border); border-radius:18px; padding:24px 28px; box-shadow:0 20px 50px rgba(0,0,0,.35); }
  .brand h1 { margin:0 0 6px; font-size:26px; letter-spacing:.3px; }
  .brand p { margin:0; color:var(--muted); font-size:13px; }
  .verdict { display:inline-block; margin-top:12px; padding:5px 14px; border-radius:999px; font-weight:700; font-size:13px; background:color-mix(in srgb,var(--accent) 18%,transparent); color:var(--accent); border:1px solid color-mix(in srgb,var(--accent) 55%,transparent); }
  .gauge { position:relative; width:126px; height:126px; display:flex; align-items:center; justify-content:center; }
  .gauge svg { transform:rotate(-90deg); }
  .gauge .num { position:absolute; text-align:center; }
  .gauge .num b { display:block; font-size:30px; color:var(--accent); line-height:1; }
  .gauge .num span { font-size:11px; color:var(--muted); }
  .grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(220px,1fr)); gap:14px; margin-top:18px; }
  .stat { background:var(--card); border:1px solid var(--border); border-radius:14px; padding:16px 18px; }
  .stat label { display:block; color:var(--muted); font-size:12px; margin-bottom:6px; }
  .stat strong { font-size:16px; }
  .card { background:var(--card); border:1px solid var(--border); border-radius:14px; padding:18px 20px; margin-top:18px; }
  .card h2 { margin:0 0 12px; font-size:16px; color:#F8FAFC; }
  table { width:100%; border-collapse:collapse; font-size:13px; }
  th,td { text-align:left; padding:9px 10px; border-bottom:1px solid rgba(35,49,84,.65); }
  th { color:var(--muted); font-weight:600; font-size:12px; }
  code { background:rgba(255,255,255,.06); padding:2px 6px; border-radius:6px; font-family:ui-monospace,SFMono-Regular,Consolas,monospace; font-size:12px; }
  .pill { display:inline-block; padding:2px 9px; border-radius:999px; font-size:12px; font-weight:600; }
  .pill.ok { background:rgba(16,185,129,.16); color:#34D399; }
  .pill.warn { background:rgba(245,158,11,.16); color:#FBBF24; }
  .pill.bad { background:rgba(239,68,68,.18); color:#F87171; }
  .pill.muted { background:rgba(148,163,184,.14); color:#94A3B8; }
  .muted { color:var(--muted); }
  ul.findings { list-style:none; padding:0; margin:0; display:grid; gap:8px; }
  .finding { padding:10px 12px; border-radius:10px; font-size:13px; border:1px solid var(--border); }
  .finding.ok { background:rgba(16,185,129,.1); border-color:rgba(16,185,129,.35); }
  .finding.warn { background:rgba(245,158,11,.1); border-color:rgba(245,158,11,.35); }
  .finding.bad { background:rgba(239,68,68,.12); border-color:rgba(239,68,68,.4); }
  footer { margin-top:22px; text-align:center; color:var(--muted); font-size:12px; }
</style>
</head>
<body>
<div class="wrap">
  <div class="hero">
    <div class="brand">
      <h1>🛡️ Claude Defender 安全体检报告</h1>
      <p>生成时间：${escHtml(ts)} · 平台：${escHtml(report.system?.platform || process.platform)} · 零依赖本地离线生成</p>
      <div class="verdict">结论：${escHtml(verdict)}</div>
    </div>
    <div class="gauge">
      <svg width="126" height="126"><circle cx="63" cy="63" r="${radius}" fill="none" stroke="#1E293B" stroke-width="10"/><circle cx="63" cy="63" r="${radius}" fill="none" stroke="${accent}" stroke-width="10" stroke-linecap="round" stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${dashOffset}"/></svg>
      <div class="num"><b>${score}</b><span>/ 100</span></div>
    </div>
  </div>

  <div class="grid">
    <div class="stat"><label>系统时区</label><strong>${escHtml(report.system?.timezone || '-')}</strong></div>
    <div class="stat"><label>系统语言</label><strong>${escHtml(report.system?.locale || '-')}</strong></div>
    <div class="stat"><label>公网 IPv6 泄露</label><strong>${(report.system?.publicIpv6 || []).length ? '<span class="pill bad">存在泄露</span>' : '<span class="pill ok">0 泄露</span>'}</strong></div>
    <div class="stat"><label>Claude Desktop 混用</label><strong>${report.system?.claudeDesktopDetected ? '<span class="pill warn">已检测到目录</span>' : '<span class="pill ok">未检测到</span>'}</strong></div>
  </div>

  <div class="card"><h2>👤 Claude 账号目录隔离 &amp; 防遥测</h2><table><thead><tr><th>槽位</th><th>登录态</th><th>userID 摘要</th><th>遥测状态</th><th>接口渠道</th></tr></thead><tbody>${accountRows}</tbody></table></div>
  <div class="card"><h2>🌐 浏览器安全 DNS (DoH) &amp; WebRTC</h2><table><thead><tr><th>浏览器</th><th>DoH</th><th>WebRTC 加固</th></tr></thead><tbody>${browserRows}</tbody></table></div>
  <div class="card"><h2>🧭 独立代理端口出口实测</h2><table><thead><tr><th>槽位</th><th>代理</th><th>国家 &amp; 出口 IP</th><th>出口时区</th><th>CF 节点</th><th>延迟</th></tr></thead><tbody>${proxyRows}</tbody></table></div>
  <div class="card"><h2>🔎 风险项检测</h2><ul class="findings">${findingItems}</ul></div>
  <div class="card"><h2>🚀 建议修复动作</h2>${actionItems}</div>
  <footer>Generated locally by Claude Defender (github.com/dogclass/claude-defender) · No data leaves your machine</footer>
</div>
</body>
</html>`;
}

export function installClaudeSessionHook(dir, { slot = 'default', scriptPath = '', dryRun = false } = {}) {
  const cli = scriptPath || fileURLToPath(import.meta.url);
  const file = path.join(dir, 'settings.json');
  const prev = readJsonSafe(file, {}) || {};
  const cmd = `node "${cli}" session-guard --slot ${safeSlot(slot)}`;
  const hooks = (prev.hooks && typeof prev.hooks === 'object') ? { ...prev.hooks } : {};
  const list = Array.isArray(hooks.SessionStart) ? [...hooks.SessionStart] : [];
  const already = list.some((entry) =>
    Array.isArray(entry?.hooks) && entry.hooks.some((h) => typeof h?.command === 'string' && h.command.includes('session-guard'))
  );
  if (already) return { file, status: 'already-installed', command: cmd };
  if (dryRun) return { file, status: 'would-install', command: cmd };
  list.push({ hooks: [{ type: 'command', command: cmd }] });
  hooks.SessionStart = list;
  if (fs.existsSync(file)) fs.copyFileSync(file, `${file}.bak-${Date.now()}`);
  writeJsonAtomic(file, { ...prev, hooks }, true);
  return { file, status: 'installed', command: cmd };
}

function cmdInstallHook(flags) {
  const dryRun = !Boolean(flags.apply) || Boolean(flags['dry-run']);
  const filter = flags.accounts ? new Set(String(flags.accounts).split(',').map((s) => s.trim()).filter(Boolean)) : null;
  const slots = discoverClaudeSlots().filter((s) => !filter || filter.has(s.slot));
  console.log(`=== 安装 Claude Code SessionStart 防泄露哨兵 Hook${dryRun ? '（只读预演，加 --apply 生效）' : ''} ===`);
  if (!slots.length) { console.log('  （未发现匹配的 ~/.claude* 目录）'); return; }
  for (const s of slots) {
    const res = installClaudeSessionHook(s.dir, { slot: s.slot, dryRun });
    console.log(`  [${s.slot}] ${res.status} → ${res.file}`);
  }
}

function cmdSessionGuard(flags) {
  const slot = safeSlot(flags.slot || 'default');
  const mf = loadManifest(flags.manifest || defaultManifestPath());
  const expected = mf.slots[slot]?.proxy || '';
  const actual = process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy || '';
  const pubV6 = getPublicIpv6List();
  const issues = [];
  if (!actual) issues.push(`未检测到代理环境变量（建议通过 claude-defender run --slot ${slot} --strict 启动，防止裸连暴露真实 IP）`);
  if (expected && actual && actual !== expected) issues.push(`代理不匹配：当前 ${actual} ≠ 槽位 [${slot}] 绑定出口 ${expected}（存在串号风险）`);
  if (pubV6.length) issues.push(`检测到本机公网 IPv6（${pubV6.map((x) => x.iface).join(', ')}）`);
  if (issues.length) {
    console.error(`[claude-defender session-guard] ⚠ 账号 [${slot}] 防泄露预警：\n  - ${issues.join('\n  - ')}`);
    if (flags.strict) process.exitCode = 1;
  } else {
    console.log(`[claude-defender session-guard] ✅ 账号 [${slot}] 代理隔离正常 (${actual})`);
  }
}

export function buildSshTunnelArgs({ host, port = 7898, sshPort = 22, key = '' } = {}) {
  const h = String(host || '').trim();
  if (!h) throw new Error('必须提供 --host <user@vps_ip>');
  const p = Number(port) || 7898;
  const sp = Number(sshPort) || 22;
  const args = [
    '-N',
    '-D', `127.0.0.1:${p}`,
    '-p', String(sp),
    '-o', 'ServerAliveInterval=30',
    '-o', 'ServerAliveCountMax=3',
    '-o', 'ExitOnForwardFailure=yes',
  ];
  if (key) args.push('-i', key);
  args.push(h);
  return args;
}

function cmdTunnel(flags) {
  if (!flags.host) die('请提供 --host <user@vps_ip>，例如：node claude-defender.mjs tunnel --host ubuntu@203.0.113.10 --port 7898');
  const port = Number(flags.port) || 7898;
  const args = buildSshTunnelArgs({ host: flags.host, port, sshPort: flags['ssh-port'] || 22, key: flags.key || '' });
  const localProxy = `socks5://127.0.0.1:${port}`;
  if (flags['save-manifest']) {
    const slot = safeSlot(flags.slot || 'default');
    const mfPath = flags.manifest || defaultManifestPath();
    const mf = loadManifest(mfPath);
    mf.slots[slot] = { ...(mf.slots[slot] || {}), proxy: localProxy };
    saveManifest(mf, mfPath);
    console.log(`✅ 已将隧道代理绑定到槽位 [${slot}] → ${localProxy}`);
  }
  if (flags['dry-run']) {
    console.log(`[DRY-RUN] ssh ${args.join(' ')}`);
    return;
  }
  console.log(`🚇 正在建立无 Clash 极简 SSH SOCKS5 隧道：${localProxy} ⇄ ${flags.host}（按 Ctrl+C 停止）`);
  const child = spawn('ssh', args, { stdio: 'inherit' });
  child.on('exit', (code) => process.exit(code ?? 0));
  child.on('error', (e) => die(`启动 ssh 失败：${e.message}`));
}

function showHelp() {
  console.log(`claude-defender — 多账号独立 IP + 证据门禁 Fail-Closed + 防 DNS/WebRTC/IPv6/遥测泄露工具（零依赖）

用法:
  node claude-defender.mjs wizard           交互式新手一键向导（支持 路线 A 本机 / 路线 B 虚拟机 / 路线 C 海外 VPS）
  node claude-defender.mjs audit            [--ports 7898,7901,...] [--json] [--html [file]] [--open]
  node claude-defender.mjs probe            --proxy http://127.0.0.1:7898,http://127.0.0.1:7901 [--json]
  node claude-defender.mjs gate             --proxy http://127.0.0.1:7901 [--peers <urls>] [--require-tz-match] [--json]
  node claude-defender.mjs clash            --in proxies.txt --out Script.js [--start-port 7898] [--save-manifest]
  node claude-defender.mjs slots            list | set --slot 2 --proxy http://127.0.0.1:7901 [--tz America/New_York] | remove --slot 2
  node claude-defender.mjs shell-init       [--shell pwsh|bash|zsh] [--slots default,2,3] [--apply]
  node claude-defender.mjs harden           [--accounts default,2,3] [--browser] [--dry-run]
  node claude-defender.mjs install-hook     [--accounts default,2] [--dry-run | --apply]
  node claude-defender.mjs session-guard    --slot 2 [--strict]
  node claude-defender.mjs tunnel           --host user@vps [--port 7898] [--ssh-port 22] [--key path] [--slot default] [--save-manifest]
  node claude-defender.mjs browser          [--slot 2] [--proxy http://127.0.0.1:7901] [--auto-tz] [--strict] [--url https://claude.ai]
  node claude-defender.mjs run              [--slot 2] [--proxy http://127.0.0.1:7901] [--auto-tz] [--strict] [--tool claude|codex] -- [args...]
  node claude-defender.mjs cleanup          --slot 2 [--dry-run | --apply] [--allow-default]
  node claude-defender.mjs killswitch-plan  [--os win|mac|linux] [--proxy-port 7898] [--json]
`);
}

function isMainModule() {
  if (!process.argv[1]) return false;
  try { return pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url; } catch { return false; }
}

if (isMainModule()) {
  const { cmd, flags, rest } = parseArgs(process.argv.slice(2));
  try {
    if (cmd === 'wizard') await cmdWizard();
    else if (cmd === 'audit') await cmdAudit(flags);
    else if (cmd === 'probe') await cmdProbe(flags);
    else if (cmd === 'gate') await cmdGate(flags);
    else if (cmd === 'clash') cmdClash(flags);
    else if (cmd === 'slots') cmdSlots(flags, rest);
    else if (cmd === 'shell-init') cmdShellInit(flags);
    else if (cmd === 'harden') cmdHarden(flags);
    else if (cmd === 'install-hook') cmdInstallHook(flags);
    else if (cmd === 'session-guard') cmdSessionGuard(flags);
    else if (cmd === 'tunnel') cmdTunnel(flags);
    else if (cmd === 'browser') await cmdBrowser(flags);
    else if (cmd === 'run') await cmdRun(flags, rest);
    else if (cmd === 'cleanup') cmdCleanup(flags);
    else if (cmd === 'killswitch-plan') cmdKillswitchPlan(flags);
    else showHelp();
  } catch (e) {
    die(e.message || String(e));
  }
}
