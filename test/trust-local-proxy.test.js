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
      const providers = [];
      box.providers = providers;
      // 宿主真实结构：connection.authentication 是**独立服务**
      // （dsh-client-connection 里 super(ctx, 'connection.authentication')），
      // 所以必须单独 provide，插件才能通过 inject 拿到；挂在 connection 对象上不算。
      const authentication = {
        register(provider) { providers.push(provider); return () => { const i = providers.indexOf(provider); if (i >= 0) providers.splice(i, 1); }; },
        /** 复刻宿主 authenticate 的 provider 遍历：取第一个返回 peer 的。 */
        authenticate(request) {
          for (const entry of [...providers]) {
            const peer = entry.authenticate(request);
            if (peer !== undefined) return { peer };
          }
          return { rejection: 401 };
        },
      };
      ctx.provide('connection.authentication', authentication);
      ctx.provide('connection', {
        authentication,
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
    inject: ['connection', 'webServer', 'connection.authentication'],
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

  await new Promise((r) => setTimeout(r, 50));
  return {
    root, box, port,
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

// 真机事故回归：本次曾把 `ctx.connection.authentication` 当作 connection 的普通属性访问，
// 而它其实是**独立服务**。未写进 inject 时 cordis 直接抛
// `cannot get property "connection.authentication" without inject`，
// 本插件是 required 插件 → 整个 DSH 启动失败。
// 这里钉住两件事：inject 必须声明该服务；且即使运行时拿不到，apply 也不得抛错。
test('inject 必须声明 connection.authentication（否则 required 插件会让宿主启动失败）', async () => {
  const { inject } = await import('../lib/index.js');
  assert.ok(
    inject.includes('connection.authentication'),
    'inject 必须包含 connection.authentication —— 它是独立服务，不是 connection 的属性；'
    + '漏掉会让 apply 抛错并导致整个 DSH 无法启动',
  );
});

test('开启开关但宿主没有 connection.authentication 时，apply 不得抛错', async () => {
  const httpServer = createServer();
  await new Promise((r) => httpServer.listen(0, '127.0.0.1', r));
  const port = httpServer.address().port;
  const root = new Context();
  let applyError = null;

  // 只提供 connection（没有 authentication 子服务）——模拟老版本 DSH
  await root.plugin({
    name: 'fake-connection',
    apply(ctx) { ctx.provide('connection', { createPeer: () => ({ id: 'p', principal: { kind: 'owner' } }) }); },
  });
  await root.plugin({ name: 'fake-web-server', apply(ctx) { new FakeWebServer(ctx, port); } });

  const home = await mkdtemp(join(tmpdir(), 'bypass-missing-'));
  const prior = process.env.DSH_HOME;
  process.env.DSH_HOME = home;
  await mkdir(join(home, 'dsh-pocket'), { recursive: true });
  await writeFile(join(home, 'dsh-pocket', 'settings.json'), JSON.stringify({ trustLocalProxySession: true }));
  try {
    root.plugin({
      name: 'dsh-pocket-nas',
      inject: ['connection', 'webServer'],
      apply(ctx) {
        try {
          apply(ctx, {}, {
            isDesktop: true, home, port: 0, dshPort: port,
            runUpdate: { currentVersion: () => 'x', loadedVersion: () => 'x', perform: async () => ({ ok: true }) },
            getGithubLatest: async () => 'x',
            createProxy: () => ({ port: 3081, close: async () => {} }),
            lanIPv4: () => '127.0.0.1',
            lanCandidates: async () => ['127.0.0.1'],
          });
        } catch (err) { applyError = err; }
      },
    });
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(applyError, null, `缺少 connection.authentication 时 apply 必须降级而非抛错，实测：${applyError?.message}`);
  } finally {
    await new Promise((r) => httpServer.close(r));
    await rm(home, { recursive: true, force: true });
    if (prior === undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME = prior;
  }
});

test('默认关闭：不开启时不注册任何认证 provider（安全默认）', async () => {
  const t = await buildTree({ enable: false });
  try {
    assert.equal(t.box.applyError, null, 'apply 不应抛错');
    assert.equal(t.box.providers.length, 0, '未开启时不得注册 authentication provider');
  } finally { await t.cleanup(); }
});

test('开启后：loopback 源经 authentication.authenticate 拿到 owner peer', async () => {
  const t = await buildTree({ enable: true });
  try {
    assert.equal(t.box.applyError, null);
    assert.equal(t.box.providers.length, 1, '应注册且只注册一个认证 provider');
    // 走宿主真实的 authenticate 遍历（readRoot 的兜底路径）
    const r = t.root.connection.authentication.authenticate(req('127.0.0.1'));
    assert.ok(r.peer, 'loopback 源应拿到 peer');
    assert.equal(r.peer.principal?.kind, 'owner', '必须是 owner peer，否则手机拿不到桌面端权限');
    // IPv4-mapped 与 ::1 也应识别
    assert.ok(t.root.connection.authentication.authenticate(req('::ffff:127.0.0.1')).peer);
    assert.ok(t.root.connection.authentication.authenticate(req('::1')).peer);
  } finally { await t.cleanup(); }
});

test('开启后：非 loopback 源一律拒绝（不能放开整个宿主）', async () => {
  const t = await buildTree({ enable: true });
  try {
    const authn = t.root.connection.authentication;
    // 外网 / 局域网直连宿主端口：provider 返回 undefined → 无 peer → 401
    assert.equal(authn.authenticate(req('203.0.113.9')).peer, undefined, '外网直连不得放行');
    assert.equal(authn.authenticate(req('192.168.31.50')).peer, undefined, '局域网直连宿主也不放行');
    // 拿不到源地址时 fail closed
    assert.equal(authn.authenticate({ socket: {} }).peer, undefined);
    assert.equal(authn.authenticate({}).peer, undefined);
  } finally { await t.cleanup(); }
});

// 真机事故回归：connection.authentication.authenticate() 的入参**没有 socket 字段**
// （remote-connection 的 readRoot 只传 { headers, method, url, signal }）。
// 旧实现只按 socket.remoteAddress 判断 → 永远拿不到 → provider 静默失效，
// 手机一直卡在宿主「连接到此 Host」登录页。必须能靠 Host 头识别代理来路。
test('authenticate 入参没有 socket 时，靠 Host 头仍能识别本机代理', async () => {
  const t = await buildTree({ enable: true });
  try {
    const authn = t.root.connection.authentication;
    // 完全模拟 readRoot 的调用形态：只有 headers/method/url/signal，没有 socket
    const readRootShape = (host) => ({
      headers: { host },
      method: 'GET',
      url: new URL('http://' + host + '/'),
      signal: new AbortController().signal,
    });
    // 本代理会把 Host 改写成 127.0.0.1:<upstreamPort>
    assert.ok(authn.authenticate(readRootShape('127.0.0.1:3080')).peer, 'Host=127.0.0.1:3080 应放行');
    assert.ok(authn.authenticate(readRootShape('localhost:3080')).peer, 'Host=localhost 应放行');
    // 非 loopback Host：必须拒绝
    assert.equal(authn.authenticate(readRootShape('example.com')).peer, undefined, '陌生 Host 不得放行');
    assert.equal(authn.authenticate(readRootShape('192.168.31.50:3080')).peer, undefined, '局域网 Host 不得放行');
    // 完全没有 host 头：fail closed
    assert.equal(authn.authenticate({ headers: {}, method: 'GET', url: new URL('http://x/') }).peer, undefined);
  } finally { await t.cleanup(); }
});

test('开启后：owner peer 复用而非每请求新建（防 scope 泄漏）', async () => {
  const t = await buildTree({ enable: true });
  try {
    const authn = t.root.connection.authentication;
    const first = authn.authenticate(req('127.0.0.1')).peer;
    const snapshot = t.box.created;
    for (let i = 0; i < 5; i++) authn.authenticate(req('127.0.0.1'));
    assert.equal(t.box.created, snapshot, 'owner peer 必须复用，不能每请求新建');
    assert.equal(authn.authenticate(req('127.0.0.1')).peer, first, '每次返回同一个 peer 实例');
  } finally { await t.cleanup(); }
});
