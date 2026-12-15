// 「本机代理会话放行宿主认证」(trustLocalProxySession) 回归。
//
// 背景：宿主把浏览器会话的 launch token 藏在 host-authentication-token 的
// BrowserAuth 实例内部，不向插件暴露；只经 `webserver/entry-url` 分发一次
// （ANNOUNCED_ROOTS 去重）。插件加载晚于 WebApp 就绪时永远拿不到 token，代理
// 便无法替手机换取宿主会话 —— 手机输完 PIN 后卡在宿主自己的
// 「Connect to this Host」401 页。
//
// 解法不走伪造 cookie（宿主 cookie 是 HMAC 签名，密钥拿不到）：
// WebServer 的准入判定是可扩展的 —— `ctx.bail(this, 'webserver/authorize', …)`
// 允许插件接管并返回自己的 admission。这里对**来自本机代理**的请求直接放行并
// 给一个 owner peer。
//
// 这里钉住三件事：
//   1. 默认关闭（不显式开启时绝不注册 hook —— 安全默认）；
//   2. 开启后只对 loopback 源放行，非 loopback 源必须交出决定权（返回 undefined）；
//   3. 匿名路由不插手，owner peer 复用而非每请求新建（防 scope 泄漏）。

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Context, Service } from '@deepseek-ai/cordis';

import { apply } from '../lib/index.js';

/** 最小 webServer（只需 port 与 register）。 */
class FakeWebServer extends Service {
  constructor(ctx, port) {
    super(ctx, 'webServer');
    this.listenedPort = port;
    this.routes = new Map();
  }
  get port() { return this.listenedPort; }
  register(route) {
    if (this.routes.has(route.path)) throw new Error(`duplicate route ${route.path}`);
    this.routes.set(route.path, route);
    return () => this.routes.delete(route.path);
  }
}

/**
 * 搭一棵真实 cordis 树跑 apply()，并抓取它注册的 `webserver/authorize` 监听器。
 * @param {object} opts
 * @param {boolean} opts.enable 是否在 settings.json 里开启 trustLocalProxySession
 */
async function buildTree({ enable = false } = {}) {
  const httpServer = createServer();
  await new Promise((r) => httpServer.listen(0, '127.0.0.1', r));
  const port = httpServer.address().port;

  const root = new Context();
  const box = { created: 0, peer: null, applyError: null };

  await root.plugin({
    name: 'fake-connection',
    apply(ctx) {
      ctx.provide('connection', {
        // 宿主真实 API：createPeer 是公开方法
        createPeer(options) {
          box.created += 1;
          const peer = { id: `peer-${box.created}`, principal: options.principal, disposed: false, dispose() { this.disposed = true; } };
          box.peer = peer;
          return peer;
        },
      });
    },
  });

  await root.plugin({
    name: 'fake-web-server',
    apply(ctx) { new FakeWebServer(ctx, port); },
  });

  const home = await mkdtemp(join(tmpdir(), 'bypass-'));
  // settingsPath() 直接读 process.env.DSH_HOME（不是 internals.home），
  // 所以测试必须把它指向临时目录，否则会读到用户真实的 ~/.dsh 配置。
  const priorDshHome = process.env.DSH_HOME;
  process.env.DSH_HOME = home;
  // settings.json 放在 $DSH_HOME/dsh-pocket/settings.json
  if (enable) {
    await mkdir(join(home, 'dsh-pocket'), { recursive: true });
    await writeFile(join(home, 'dsh-pocket', 'settings.json'), JSON.stringify({ trustLocalProxySession: true }));
  }

  root.plugin({
    name: 'dsh-pocket-nas',
    inject: ['connection', 'webServer'],
    apply(ctx) {
      try {
        apply(ctx, {}, {
          isDesktop: true,
          home,
          port: 0,
          dshPort: port,
          runUpdate: { currentVersion: () => 'x', loadedVersion: () => 'x', perform: async () => ({ ok: true }) },
          getGithubLatest: async () => 'x',
          createProxy: () => ({ port: 3081, close: async () => {} }),
          lanIPv4: () => '127.0.0.1',
          lanCandidates: async () => ['127.0.0.1'],
        });
      } catch (err) { box.applyError = err; }
    },
  });

  // 抓 webserver/authorize 监听器
  const hooks = [];
  root.bail = (...args) => {
    // 只拦截 authorize 事件；其余走原实现
    const [, name] = args;
    if (name === 'webserver/authorize') {
      const result = [];
      for (const hook of hooks) {
        const r = hook(...args.slice(2));
        if (r !== undefined && r !== null && r !== false) result.push(r);
      }
      return result[0];
    }
    return undefined;
  };
  const origOn = root.on.bind(root);
  root.on = (name, fn, opts) => {
    if (name === 'webserver/authorize') { hooks.push(fn); return () => {}; }
    return origOn(name, fn, opts);
  };

  await new Promise((r) => setTimeout(r, 50));
  return {
    root, box, hooks, port,
    cleanup: async () => {
      await root.dispose?.();
      await new Promise((r) => httpServer.close(r));
      await rm(home, { recursive: true, force: true });
      if (priorDshHome === undefined) delete process.env.DSH_HOME;
      else process.env.DSH_HOME = priorDshHome;
    },
  };
}

/** 构造一个 authorize 事件的 request 参数。 */
function req(remoteAddress, { policy } = {}) {
  return { socket: { remoteAddress }, headers: { host: '127.0.0.1:3080' }, method: 'GET', url: new URL('http://x/'), transport: 'http', signal: new AbortController().signal };
}

test('默认关闭：不开启时不注册按 author 的放行 hook（安全默认）', async () => {
  const t = await buildTree({ enable: false });
  try {
    assert.equal(t.box.applyError, null, 'apply 不应抛错');
    assert.equal(t.hooks.length, 0, '未开启时不得注册 webserver/authorize 监听器');
  } finally { await t.cleanup(); }
});

test('开启后：loopback 源请求被放行并拿到 owner peer', async () => {
  const t = await buildTree({ enable: true });
  try {
    assert.equal(t.box.applyError, null);
    assert.equal(t.hooks.length, 1, '应注册且只注册一个 authorize 监听器');
    const hook = t.hooks[0];
    // 代理以 127.0.0.1 回连宿主
    const r = hook(req('127.0.0.1'), 'required');
    assert.ok(r, 'loopback 源应返回 admission');
    assert.equal(r.kind, 'allow');
    assert.equal(r.peer?.principal?.kind, 'owner', '必须给 owner peer，否则手机拿不到桌面端权限');
    // IPv4-mapped 与 ::1 也应识别
    assert.equal(hook(req('::ffff:127.0.0.1'), 'required')?.kind, 'allow');
    assert.equal(hook(req('::1'), 'required')?.kind, 'allow');
  } finally { await t.cleanup(); }
});

test('开启后：非 loopback 源必须交出决定权（不能放开整个宿主）', async () => {
  const t = await buildTree({ enable: true });
  try {
    const hook = t.hooks[0];
    // 外网直连宿主端口：必须返回 undefined，让宿主自己做认证
    assert.equal(hook(req('203.0.113.9'), 'required'), undefined, '非 loopback 源不得放行');
    assert.equal(hook(req('192.168.31.50'), 'required'), undefined, '局域网直连宿主也不放行');
    // 拿不到源地址时不放行（fail closed）
    assert.equal(hook({ socket: {} }, 'required'), undefined);
    assert.equal(hook({}, 'required'), undefined);
  } finally { await t.cleanup(); }
});

test('开启后：匿名路由不插手，owner peer 复用而非每请求新建', async () => {
  const t = await buildTree({ enable: true });
  try {
    const hook = t.hooks[0];
    // anonymous 交给宿主（/pairing/* 等匿名端点不应被我们接管）
    assert.equal(hook(req('127.0.0.1'), 'anonymous'), undefined, '匿名路由必须交出决定权');
    // 多次请求复用同一个 peer（每请求新建会累积 scope 泄漏）
    const first = hook(req('127.0.0.1'), 'required');
    const snapshot = t.box.created;
    for (let i = 0; i < 5; i++) hook(req('127.0.0.1'), 'required');
    assert.equal(t.box.created, snapshot, 'owner peer 必须复用，不能每请求新建');
    assert.equal(hook(req('127.0.0.1'), 'required').peer, first.peer, '每次返回同一个 peer 实例');
  } finally { await t.cleanup(); }
});
