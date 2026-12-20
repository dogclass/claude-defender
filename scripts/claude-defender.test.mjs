import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import net from 'node:net';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import {
  parseProxyLine,
  allocatePorts,
  generateClashScript,
  hardenChromeProfileDir,
  hardenClaudeSettings,
  languageForCountry,
  computeRiskVerdict,
  loadManifest,
  saveManifest,
  cleanupSlot,
  buildKillswitchPlan,
  buildShellSnippet,
  installShellBlock,
  findProjectSlot,
  renderAuditHtml,
  installClaudeSessionHook,
  buildSshTunnelArgs,
  testTcp,
  runGate,
  DOH_TEMPLATE,
  CLAUDE_PRIVACY_ENV,
} from './claude-defender.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLI_PATH = path.join(__dirname, 'claude-defender.mjs');
const SKILL_CLI_PATH = path.resolve(__dirname, '../skills/claude-defender/scripts/claude-defender.mjs');

test('parseProxyLine supports URL and host:port:user:pass formats', () => {
  assert.equal(parseProxyLine('# comment'), null);
  assert.equal(parseProxyLine('   '), null);

  const p1 = parseProxyLine('http://alice:p%40ss@198.51.100.10:20001');
  assert.deepEqual(p1, { type: 'http', server: '198.51.100.10', port: 20001, username: 'alice', password: 'p@ss' });

  const p2 = parseProxyLine('socks5://bob:secret@203.0.113.20:1080');
  assert.deepEqual(p2, { type: 'socks5', server: '203.0.113.20', port: 1080, username: 'bob', password: 'secret' });

  const p3 = parseProxyLine('198.51.100.12:30001:user3:pa:ss');
  assert.deepEqual(p3, { type: 'http', server: '198.51.100.12', port: 30001, username: 'user3', password: 'pa:ss' });

  assert.throws(() => parseProxyLine('invalid-line'));
});

test('allocatePorts skips reserved Clash/system ports 7897/7899/7900', () => {
  assert.deepEqual(allocatePorts(4, 7898), [7898, 7901, 7902, 7903]);
  assert.deepEqual(allocatePorts(3, 7897), [7898, 7901, 7902]);
});

test('generateClashScript produces valid Mihomo main(config) with DNS leak protection and isolated listeners', () => {
  const input = [
    'http://u1:p1@198.51.100.10:20001',
    'socks5://u2:p2@198.51.100.11:20002',
    '198.51.100.12:20003:u3:p3',
  ].join('\n');

  const { script, mappings } = generateClashScript(input, { startPort: 7898 });
  assert.equal(mappings.length, 3);
  assert.deepEqual(mappings.map((m) => m.localUrl), [
    'http://127.0.0.1:7898',
    'http://127.0.0.1:7901',
    'http://127.0.0.1:7902',
  ]);

  const sandbox = {};
  vm.runInNewContext(`${script}\nthis.main = main;`, sandbox);
  const out = sandbox.main({
    proxies: [
      { name: '美国-高速01', type: 'ss', server: 'example.com', port: 443 },
      { name: '剩余流量：100GB', type: 'ss', server: 'example.com', port: 443 },
    ],
    'proxy-groups': [],
    rules: ['MATCH,DIRECT'],
  });

  assert.equal(out.ipv6, false);
  assert.equal(out.dns.ipv6, false);
  assert.equal(out.dns['respect-rules'], true);
  assert.equal(out['global-client-fingerprint'], 'chrome');
  assert.ok(out.dns.nameserver.includes('https://1.1.1.1/dns-query'));
  assert.equal(out.listeners.length, 3);
  assert.deepEqual([...out.listeners.map((l) => l.port)], [7898, 7901, 7902]);
  assert.ok(out.rules.includes('AND,((NETWORK,UDP),(DST-PORT,443)),REJECT'));
  assert.ok(out.rules.includes('IP-CIDR6,::1/128,DIRECT,no-resolve'));
  const v6RejectIdx = out.rules.indexOf('IP-CIDR6,::/0,REJECT,no-resolve');
  const matchIdx = out.rules.indexOf('MATCH,DIRECT');
  assert.ok(v6RejectIdx > 0 && v6RejectIdx < matchIdx);
  assert.ok(out.rules.includes('DOMAIN-SUFFIX,cloudflare-dns.com,AI-ISP-EXIT'));
  assert.ok(out.rules.includes('DOMAIN-SUFFIX,anthropic.com,AI-ISP-EXIT'));
  const fb = out['proxy-groups'].find((g) => g.name === 'AI前置-自动故障转移');
  assert.equal(fb.type, 'fallback');
  assert.deepEqual([...fb.proxies], ['美国-高速01']);
});

test('hardenChromeProfileDir writes Secure DoH, WebRTC policy and language across all profiles', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cd-chrome-'));
  try {
    fs.mkdirSync(path.join(tmp, 'Default'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'Profile 2'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'Local State'), JSON.stringify({ existing: true }), 'utf8');
    fs.writeFileSync(path.join(tmp, 'Profile 2', 'Preferences'), JSON.stringify({ custom: 1 }), 'utf8');

    const res = hardenChromeProfileDir(tmp, { acceptLanguages: 'en-US,en', allProfiles: true, backup: true });
    assert.deepEqual(res.profiles.sort(), ['Default', 'Profile 2']);

    const ls = JSON.parse(fs.readFileSync(path.join(tmp, 'Local State'), 'utf8'));
    assert.equal(ls.existing, true);
    assert.deepEqual(ls.dns_over_https, { mode: 'secure', templates: DOH_TEMPLATE });

    const p2 = JSON.parse(fs.readFileSync(path.join(tmp, 'Profile 2', 'Preferences'), 'utf8'));
    assert.equal(p2.custom, 1);
    assert.equal(p2.webrtc.ip_handling_policy, 'disable_non_proxied_udp');
    assert.equal(p2.dns_prefetching.enabled, false);
    assert.equal(p2.net.network_prediction_options, 2);
    assert.equal(p2.intl.accept_languages, 'en-US,en');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('hardenClaudeSettings preserves existing keys, writes privacy env, and is idempotent', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cd-claude-'));
  try {
    const file = path.join(tmp, 'settings.json');
    fs.writeFileSync(file, JSON.stringify({ model: 'opus', env: { CUSTOM_KEY: 'keep' } }), 'utf8');

    const dry = hardenClaudeSettings(tmp, true);
    assert.equal(dry.status, 'would-update');

    const r1 = hardenClaudeSettings(tmp, false);
    assert.equal(r1.status, 'updated');
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(saved.model, 'opus');
    assert.equal(saved.env.CUSTOM_KEY, 'keep');
    for (const [k, v] of Object.entries(CLAUDE_PRIVACY_ENV)) {
      assert.equal(saved.env[k], v);
    }

    const r2 = hardenClaudeSettings(tmp, false);
    assert.equal(r2.status, 'already-hardened');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('runGate enforces Fail-Closed on restricted region, IP collision, and IPv6 leak', async () => {
  const okProbe = async (url) => ({
    ok: true, label: url, ip: url.endsWith('7898') ? '198.51.100.10' : '203.0.113.20',
    country: 'US', timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, colo: 'IAD', latencyMs: 50,
  });

  const pass = await runGate('http://127.0.0.1:7898', {
    peers: ['http://127.0.0.1:7901'],
    probeFn: okProbe,
    ipv6Fn: () => [],
  });
  assert.equal(pass.ok, true);
  assert.equal(pass.exitCode, 0);

  const collision = await runGate('http://127.0.0.1:7898', {
    peers: ['http://127.0.0.1:7901'],
    probeFn: async (url) => ({ ok: true, label: url, ip: '198.51.100.10', country: 'US', timezone: 'America/New_York', latencyMs: 40 }),
    ipv6Fn: () => [],
  });
  assert.equal(collision.ok, false);
  assert.equal(collision.exitCode, 2);

  const restricted = await runGate('http://127.0.0.1:7898', {
    probeFn: async (url) => ({ ok: true, label: url, ip: '198.51.100.99', country: 'HK', regionWarn: '受限地区 HK', latencyMs: 40 }),
    ipv6Fn: () => [],
  });
  assert.equal(restricted.ok, false);
  assert.equal(restricted.exitCode, 1);

  const v6Leak = await runGate('http://127.0.0.1:7898', {
    probeFn: okProbe,
    ipv6Fn: () => [{ iface: 'eth0', prefix: '2001:db8:123...' }],
  });
  assert.equal(v6Leak.ok, false);
  assert.equal(v6Leak.exitCode, 1);
});

test('testTcp rejects closed local port quickly (Fail-Closed)', async () => {
  const srv = net.createServer();
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const { port } = srv.address();
  await new Promise((r) => srv.close(r));

  const res = await testTcp(`http://127.0.0.1:${port}`, 400);
  assert.equal(res.ok, false);
});

test('manifest roundtrip, languageForCountry, computeRiskVerdict, and skill script parity', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cd-mf-'));
  try {
    const mfPath = path.join(tmp, 'accounts.json');
    saveManifest({ slots: { default: { proxy: 'http://127.0.0.1:7898' } } }, mfPath);
    const loaded = loadManifest(mfPath);
    assert.equal(loaded.slots.default.proxy, 'http://127.0.0.1:7898');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  assert.equal(languageForCountry('US'), 'en-US,en');
  assert.equal(languageForCountry('jp'), 'ja-JP,ja,en');
  assert.equal(computeRiskVerdict([]).verdict, 'PASS');
  assert.equal(computeRiskVerdict([{ level: 'WARN' }]).verdict, 'WARN');
  assert.equal(computeRiskVerdict([{ level: 'BLOCK' }]).verdict, 'BLOCK');

  // Ensure root CLI and skill-bundled CLI are byte-identical
  assert.equal(fs.readFileSync(CLI_PATH, 'utf8'), fs.readFileSync(SKILL_CLI_PATH, 'utf8'));

  // CLI --help smoke test
  const run = spawnSync(process.execPath, [CLI_PATH, '--help'], { encoding: 'utf8' });
  assert.equal(run.status, 0);
  assert.match(run.stdout, /claude-defender/);
  assert.match(run.stdout, /wizard/);
  assert.match(run.stdout, /shell-init/);
  assert.match(run.stdout, /install-hook/);
  assert.match(run.stdout, /tunnel/);
  assert.match(run.stdout, /cleanup/);
  assert.match(run.stdout, /killswitch-plan/);
});

test('cleanupSlot protects default, previews in dry-run, and reversibly archives on apply', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cd-clean-'));
  try {
    const slotDir = path.join(tmp, '.claude-2');
    const profDir = path.join(tmp, '.claude-defender', 'profiles', 'claude-2');
    const mfPath = path.join(tmp, '.claude-defender', 'accounts.json');
    fs.mkdirSync(slotDir, { recursive: true });
    fs.mkdirSync(profDir, { recursive: true });
    fs.writeFileSync(path.join(slotDir, 'settings.json'), '{}', 'utf8');
    saveManifest({ slots: { default: { proxy: 'http://127.0.0.1:7898' }, 2: { proxy: 'http://127.0.0.1:7901' } } }, mfPath);

    // Protects default slot unless --allow-default is passed
    assert.throws(() => cleanupSlot('default', { homeDir: tmp, manifestPath: mfPath, apply: false }));

    // Dry-run does not mutate disk
    const dry = cleanupSlot('2', { homeDir: tmp, manifestPath: mfPath, apply: false });
    assert.equal(dry.mode, 'dry-run');
    assert.equal(dry.targets.length, 2);
    assert.equal(dry.hasManifest, true);
    assert.equal(fs.existsSync(slotDir), true);

    // Apply moves directories into archive and removes only slot 2 from manifest
    const applied = cleanupSlot('2', { homeDir: tmp, manifestPath: mfPath, apply: true });
    assert.equal(applied.mode, 'applied');
    assert.equal(fs.existsSync(slotDir), false);
    assert.equal(fs.existsSync(profDir), false);
    assert.ok(applied.archiveDir && fs.existsSync(applied.archiveDir));
    const mfAfter = loadManifest(mfPath);
    assert.equal(mfAfter.slots['2'], undefined);
    assert.equal(mfAfter.slots.default.proxy, 'http://127.0.0.1:7898');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('buildKillswitchPlan returns read-only IPv6 & firewall commands with rollback for win/mac/linux', () => {
  for (const osName of ['win', 'mac', 'linux']) {
    const plan = buildKillswitchPlan({ platform: osName, proxyPort: 7901 });
    assert.ok(plan.disableIpv6.length > 0);
    assert.ok(plan.rollbackIpv6.length > 0);
    assert.ok(plan.killswitch.length > 0);
    assert.ok(plan.rollbackKillswitch.length > 0);
    assert.match(plan.verify[0], /7901/);
  }
});

test('buildShellSnippet & installShellBlock are idempotent across pwsh and bash/zsh', () => {
  const pwsh = buildShellSnippet({ shell: 'pwsh', scriptPath: 'C:\\tools\\claude-defender.mjs', slots: ['default', '2', 'work'] });
  assert.match(pwsh, /function claude1 /);
  assert.match(pwsh, /function claude2 /);
  assert.match(pwsh, /function claude-work /);
  assert.match(pwsh, /function claude-web /);

  const zsh = buildShellSnippet({ shell: 'zsh', scriptPath: '/opt/claude-defender.mjs', slots: ['default', '2'] });
  assert.match(zsh, /alias claude1=/);
  assert.match(zsh, /alias claude2=/);
  assert.match(zsh, /claude-web\(\)/);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cd-sh-'));
  try {
    const profile = path.join(tmp, '.zshrc');
    fs.writeFileSync(profile, '# existing user config\nexport FOO=bar\n', 'utf8');
    installShellBlock(profile, zsh);
    installShellBlock(profile, zsh); // second call must replace cleanly, not duplicate
    const content = fs.readFileSync(profile, 'utf8');
    assert.equal(content.match(/# >>> claude-defender >>>/g).length, 1);
    assert.match(content, /export FOO=bar/);
    const backups = fs.readdirSync(tmp).filter((n) => n.startsWith('.zshrc.bak-'));
    assert.ok(backups.length >= 1);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('all one-click installer scripts exist and shell scripts use Unix LF line endings', () => {
  const installDir = path.resolve(__dirname, '../install');
  const expected = [
    'local-setup.ps1',
    'local-setup.sh',
    'vm-bootstrap.sh',
    'vm-reset-identity.sh',
    'vps-bootstrap.sh',
    'docker/Dockerfile',
    'docker/entrypoint.sh',
    'docker/docker-compose.yml',
    'docker/docker-launch.sh',
    'docker/docker-launch.ps1',
  ];
  for (const name of expected) {
    const full = path.join(installDir, name);
    assert.ok(fs.existsSync(full), `missing installer: ${name}`);
    if (name.endsWith('.sh')) {
      const raw = fs.readFileSync(full, 'utf8');
      assert.ok(!raw.includes('\r\n'), `${name} must use LF line endings for Linux/macOS`);
    }
  }
});

test('findProjectSlot walks ancestor directories for .claude-slot', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cd-slot-'));
  try {
    const nested = path.join(root, 'packages', 'api', 'src');
    fs.mkdirSync(nested, { recursive: true });
    fs.writeFileSync(path.join(root, '.claude-slot'), '# work account\nwork-2\n', 'utf8');
    const hit = findProjectSlot(nested);
    assert.equal(hit.slot, 'work-2');
    assert.equal(hit.file, path.join(root, '.claude-slot'));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('renderAuditHtml renders dark dashboard and escapes HTML safely', () => {
  const html = renderAuditHtml({
    verdict: 'WARN',
    score: 85,
    system: { platform: 'win32', timezone: 'America/New_York', locale: 'en-US', publicIpv6: [] },
    accounts: [{ slot: 'default', loggedIn: true, userIdHash: 'abcd1234', telemetryDisabled: true, customBaseUrl: false }],
    browsers: [{ name: 'Chrome', dohSecure: true, profilesChecked: 2, unhardenedWebrtc: [] }],
    proxies: [{ slot: 'default', ok: true, label: '127.0.0.1:7898', country: 'US', ip: '198.51.100.10', timezone: 'America/New_York', colo: 'IAD', latencyMs: 120 }],
    findings: [{ level: 'WARN', area: 'test', message: '<script>alert(1)</script>' }],
    nextActions: ['Run harden'],
  });
  assert.match(html, /Claude Defender 安全体检报告/);
  assert.match(html, /85/);
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
});

test('installClaudeSessionHook preserves existing hooks and is idempotent', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cd-hook-'));
  try {
    const file = path.join(tmp, 'settings.json');
    fs.writeFileSync(file, JSON.stringify({ hooks: { PreToolUse: [{ hooks: [{ type: 'command', command: 'echo ok' }] }] } }), 'utf8');
    const dry = installClaudeSessionHook(tmp, { slot: '2', scriptPath: '/opt/cd.mjs', dryRun: true });
    assert.equal(dry.status, 'would-install');
    const r1 = installClaudeSessionHook(tmp, { slot: '2', scriptPath: '/opt/cd.mjs', dryRun: false });
    assert.equal(r1.status, 'installed');
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(saved.hooks.PreToolUse.length, 1);
    assert.equal(saved.hooks.SessionStart.length, 1);
    assert.match(saved.hooks.SessionStart[0].hooks[0].command, /session-guard --slot 2/);
    const r2 = installClaudeSessionHook(tmp, { slot: '2', scriptPath: '/opt/cd.mjs', dryRun: false });
    assert.equal(r2.status, 'already-installed');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('buildSshTunnelArgs produces safe dynamic SOCKS5 tunnel flags', () => {
  const args = buildSshTunnelArgs({ host: 'ubuntu@203.0.113.10', port: 7901, sshPort: 2222, key: '~/.ssh/id_ed25519' });
  assert.ok(args.includes('-N'));
  assert.ok(args.includes('127.0.0.1:7901'));
  assert.ok(args.includes('2222'));
  assert.ok(args.includes('ExitOnForwardFailure=yes'));
  assert.equal(args.at(-1), 'ubuntu@203.0.113.10');
});
