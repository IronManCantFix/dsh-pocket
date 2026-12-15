// launchToken 兼容性回归（issue #77；DSH 0.2.3-alpha.4 破坏性变更）
//
// 背景：上游要求根路径带一次 `?token=<launchToken>` 换 cookie，否则 /api 与 WebSocket 全 401。
// 0.2.3-alpha.4 起 `connection.authenticatedUrl` 不再存在，token 改由 `webserver/entry-url`
// 事件发布（dsh-web-app 在 announceReady 时 `ctx.emit(ctx.webServer, 'webserver/entry-url',
// appRootUrl(), entries)`，dsh-host-authentication-token 的监听器往里 push
// `{ label: 'dsh web', url: auth.authenticatedUrl(baseUrl), open: true }`）。
//
// 这里用**真实 cordis**（peerDependency）搭最小树跑真实 apply()，并经由 service 层
// `internals.createProxy` 接缝**捕获 apply 真实传给代理的那个 launchToken 闭包**，
// 从而直接断言返回值——这是本文件最关键的证据。

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Context, Service } from '@deepseek-ai/cordis';

import { apply, extractLaunchToken, pickLaunchTokenFromEntries } from '../lib/index.js';

// 上游真实形态：encodeBase64Url(randomBytes(32)) → 恰好 43 个 [A-Za-z0-9_-]
const TOKEN = 'RPk7Gn8mQlWafU0bsuCyrvYGR4rE2nzlcoh-HUR2k0A';
const TOKEN_ALT = 'xg9OIVbxEhOa62y8SIFn0Lly4UUDkFStE2GvmD5IuhM';
assert.equal(TOKEN.length, 43);
assert.equal(TOKEN_ALT.length, 43);
assert.match(TOKEN, /^[A-Za-z0-9_-]{43}$/);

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
 * 搭一棵真实 cordis 树跑 apply()。
 * @param {object} opts
 * @param {boolean} opts.withAuthenticatedUrl 给 connection 挂旧的 authenticatedUrl
 * @param {boolean} opts.breakCtxOn 让 ctx.on 抛错（验证注册失败不拖垮 apply）
 */
async function buildTree({ withAuthenticatedUrl = false, breakCtxOn = false } = {}) {
  const httpServer = createServer();
  await new Promise((r) => httpServer.listen(0, '127.0.0.1', r));
  const port = httpServer.address().port;

  const root = new Context();
  const box = { capturedLaunchToken: null, applyError: null, warns: [], webServer: null };

  await root.plugin({
    name: 'fake-connection',
    apply(ctx) {
      // 宿主真实结构：connection.authentication 是独立服务（插件 inject 里声明了它，
      // 缺失会导致 cordis 抛 cannot get property ... without inject）。
      // 本文件只关心 launchToken，给它一个最小空壳即可。
      const authentication = { register: () => () => {}, authenticate: () => ({ rejection: 401 }) };
      ctx.provide('connection.authentication', authentication);
      ctx.provide('connection', withAuthenticatedUrl
        ? { authentication, authenticatedUrl: (base) => `${base}/?token=${TOKEN}` }
        : { authentication });
    },
  });

  await root.plugin({
    name: 'fake-web-server',
    apply(ctx) { box.webServer = new FakeWebServer(ctx, port); },
  });

  const home = await mkdtemp(join(tmpdir(), 'launch-token-'));
  const fiber = root.plugin({
    name: 'dsh-pocket-nas',
    inject: ['connection', 'webServer', 'connection.authentication'],
    apply(ctx) {
      if (breakCtxOn) {
        const realOn = ctx.on.bind(ctx);
        ctx.on = () => { throw new Error('events unavailable'); };
        try { run(ctx); } catch (err) { box.applyError = err; } finally { ctx.on = realOn; }
        return;
      }
      run(ctx);
    },
  });

  function run(ctx) {
    try {
      apply(ctx, {}, {
        isDesktop: true,
        home,
        port: 0,
        // 必须非 0：apply 开头 `if (!dshPort) return`（0 会被当成「拿不到端口」提前返回）
        dshPort: port,
        runUpdate: { currentVersion: () => 'x', loadedVersion: () => 'x', perform: async () => ({ ok: true }) },
        getGithubLatest: async () => 'x',
        // service 层接缝：捕获真实传给代理的 launchToken 闭包（不真起代理）。
        // 注意 `internals` 会被整体透传给 createPocketService（lib/index.js:439），
        // 所以 createProxy 必须放在 internals 顶层，不能多套一层。
        createProxy: (opts) => {
          box.capturedLaunchToken = opts.launchToken;
          return { port: 3081, close: async () => {} };
        },
        lanIPv4: () => '127.0.0.1',
        lanCandidates: async () => ['127.0.0.1'],
      });
    } catch (err) { box.applyError = err; }
  }

  await fiber;
  // apply 里 `void service.startProxy()` 是异步的，等它跑到 createProxy 接缝
  for (let i = 0; i < 50 && box.capturedLaunchToken === null; i++) {
    await new Promise((r) => setTimeout(r, 20));
  }
  return { root, box, httpServer, port, fiber, home };
}

async function cleanup(tree) {
  try { await tree.fiber.dispose(); } catch { /* ignore */ }
  tree.httpServer.close();
  await rm(tree.home, { recursive: true, force: true }).catch(() => {});
}

/**
 * 模拟 dsh-web-app + host-authentication-token 的一次真实 emit。
 *
 * 关键时序（实测确认）：cordis 的 emit 按**注册顺序**同步调用监听器；上游 entry 由
 * host-authentication-token 的监听器在 emit 期间 push。本插件通常**先于**它注册
 * （插件加载顺序），所以我们的监听器跑的时候 entries 还是空的 —— 这正是必须靠
 * 「微任务里补读一次」才能拿到 token 的原因。这里刻意复刻这个最坏顺序。
 */
function emitEntryUrl(tree, token, baseUrl) {
  const entries = [];
  if (token) {
    // 注册一个「上游发布方」监听器：排在 apply 的监听器之后（模拟真实注册顺序）
    const off = tree.root.on('webserver/entry-url', (_b, list) => {
      list.push({ label: 'dsh web', url: `${baseUrl}/?token=${token}`, open: true });
    });
    try {
      tree.root.emit(tree.box.webServer, 'webserver/entry-url', baseUrl, entries);
    } finally { off(); }
  } else {
    tree.root.emit(tree.box.webServer, 'webserver/entry-url', baseUrl, entries);
  }
  return entries;
}

/** 等微任务队列清空（rememberLaunchToken 的补读发生在微任务里）。 */
const flushMicrotasks = () => new Promise((r) => setTimeout(r, 0));

// ---------- 1. 纯函数：从 entry URL / entries 解析 token ----------

test('extractLaunchToken：解析上游 authenticatedUrl 形态的 entry URL', () => {
  assert.equal(extractLaunchToken(`http://127.0.0.1:3080/?token=${TOKEN}`), TOKEN);
  assert.equal(extractLaunchToken(`https://example.test:443/?foo=bar&token=${TOKEN}`), TOKEN);
  assert.equal(extractLaunchToken(`http://127.0.0.1:3080/?token=${'a'.repeat(43)}`), 'a'.repeat(43));
});

test('extractLaunchToken：非法输入一律返回空串（不抛错）', () => {
  for (const bad of [
    undefined, null, 42, {}, '', 'not a url',
    'http://127.0.0.1:3080/',                     // 没有 token
    `http://127.0.0.1:3080/?token=${TOKEN}x`,     // 44 位
    'http://127.0.0.1:3080/?token=short',         // 太短
    `http://127.0.0.1:3080/?token=${'+'.repeat(43)}`, // 43 位但非 baseurl 字符
  ]) {
    assert.equal(extractLaunchToken(bad), '', `应拒绝：${String(bad)}`);
  }
  // 多值 token：上游 authorizeIndex 要求恰好一个
  assert.equal(extractLaunchToken(`http://x/?token=${TOKEN}&token=${TOKEN_ALT}`), '');
});

test('pickLaunchTokenFromEntries：优先 dsh web，其次任意合法 entry', () => {
  assert.equal(pickLaunchTokenFromEntries([
    { label: 'public', url: 'http://192.168.1.2:3080/', open: false },
    { label: 'dsh web', url: `http://127.0.0.1:3080/?token=${TOKEN}`, open: true },
  ]), TOKEN);
  assert.equal(pickLaunchTokenFromEntries([
    { label: 'something else', url: `http://127.0.0.1:3080/?token=${TOKEN_ALT}`, open: true },
  ]), TOKEN_ALT);
  assert.equal(pickLaunchTokenFromEntries([{ label: 'dsh web', url: 'http://127.0.0.1:3080/' }]), '');
  for (const bad of [undefined, null, 'x', 42, {}]) {
    assert.equal(pickLaunchTokenFromEntries(bad), '');
  }
});

// ---------- 2. 真实 apply()：事件路径（0.2.3-alpha.4）----------

test('apply：launchToken 从 webserver/entry-url 事件取到 token（0.2.3-alpha.4 主路径）', async () => {
  const tree = await buildTree();
  try {
    assert.equal(tree.box.applyError, null, tree.box.applyError?.message ?? '');
    assert.equal(typeof tree.box.capturedLaunchToken, 'function', 'apply 必须把 launchToken 传给代理');

    // 事件尚未 emit：拿不到 token（老行为：返回空，代理降级）
    assert.equal(tree.box.capturedLaunchToken(), '');

    emitEntryUrl(tree, TOKEN, `http://127.0.0.1:${tree.port}`);
    await flushMicrotasks();

    // emit 之后每次请求实时读到 token（proxy.mjs:853 每请求调用）
    assert.equal(tree.box.capturedLaunchToken(), TOKEN);
    assert.equal(tree.box.capturedLaunchToken(), TOKEN, '可重复读取（逐请求调用）');

    // token 轮换（每次进程启动都变）→ 新 emit 覆盖旧值
    emitEntryUrl(tree, TOKEN_ALT, `http://127.0.0.1:${tree.port}`);
    await flushMicrotasks();
    assert.equal(tree.box.capturedLaunchToken(), TOKEN_ALT);
  } finally { await cleanup(tree); }
});

test('apply：没有 token 的 entry 不会污染缓存', async () => {
  const tree = await buildTree();
  try {
    emitEntryUrl(tree, TOKEN, `http://127.0.0.1:${tree.port}`);
    await flushMicrotasks();
    assert.equal(tree.box.capturedLaunchToken(), TOKEN);
    // 后续一次不含 token 的 emit（例如别的插件贡献的公开 entry）不应清掉已有 token
    emitEntryUrl(tree, null, `http://127.0.0.1:${tree.port}`);
    await flushMicrotasks();
    assert.equal(tree.box.capturedLaunchToken(), TOKEN);
  } finally { await cleanup(tree); }
});

test('apply：同时注册普通与 global 两种 entry-url 监听器（隔离兜底）', async () => {
  // 为什么不能直接测「隔离场景」：本插件 inject: ['connection','webServer']，一旦 webServer
  // 被 isolate，注入无法解析 → fiber 根本不激活、apply 不执行（已实测）。所以隔离场景下
  // 插件整体不工作，不存在「apply 跑了但收不到事件」的状态。
  // 但上游文档明确「ordinary listeners follow its webServer isolation, while explicitly
  // global listeners receive every instance」——为将来可能的隔离/多实例场景，我们仍两种都注册。
  // 这里直接断言注册事实：global 监听器必须在，且能独立把 token 记下来。
  const tree = await buildTree();
  try {
    assert.equal(tree.box.applyError, null, tree.box.applyError?.message ?? '');
    const registered = tree.root.events?._hooks?.['webserver/entry-url'] ?? [];
    const globals = registered.filter((h) => h.global);
    assert.ok(globals.length >= 1, '必须注册至少一个 global 监听器作为隔离兜底');

    // global 监听器自身可用：直接调用它，token 应被缓存
    const entries = [{ label: 'dsh web', url: `http://127.0.0.1:${tree.port}/?token=${TOKEN}`, open: true }];
    globals[0].callback(`http://127.0.0.1:${tree.port}`, entries);
    await flushMicrotasks();
    assert.equal(tree.box.capturedLaunchToken(), TOKEN, 'global 监听器能独立取到 token');
  } finally { await cleanup(tree); }
});

// ---------- 3. 兜底与不抛错保证 ----------

test('apply：无事件、无 authenticatedUrl → 返回空串且不抛错', async () => {
  const tree = await buildTree();
  try {
    assert.equal(tree.box.applyError, null, tree.box.applyError?.message ?? '');
    assert.equal(tree.box.capturedLaunchToken(), '');
  } finally { await cleanup(tree); }
});

test('apply：旧版 authenticatedUrl 兜底仍可用（老版本 DSH）', async () => {
  const tree = await buildTree({ withAuthenticatedUrl: true });
  try {
    assert.equal(tree.box.applyError, null, tree.box.applyError?.message ?? '');
    // 事件没 emit，走旧接口
    assert.equal(tree.box.capturedLaunchToken(), TOKEN, '旧接口兜底生效');
  } finally { await cleanup(tree); }
});

test('apply：事件优先于旧接口（两者都在时用事件值）', async () => {
  const tree = await buildTree({ withAuthenticatedUrl: true });
  try {
    assert.equal(tree.box.capturedLaunchToken(), TOKEN, '先走旧接口');
    emitEntryUrl(tree, TOKEN_ALT, `http://127.0.0.1:${tree.port}`);
    await flushMicrotasks();
    assert.equal(tree.box.capturedLaunchToken(), TOKEN_ALT, '事件值覆盖旧接口值');
  } finally { await cleanup(tree); }
});

test('apply：ctx.on 抛错也不拖垮 apply，且旧接口兜底仍可用', async () => {
  const tree = await buildTree({ breakCtxOn: true, withAuthenticatedUrl: true });
  try {
    assert.equal(tree.box.applyError, null, `ctx.on 抛错不应拖垮 apply：${tree.box.applyError?.message ?? ''}`);
    assert.equal(tree.box.capturedLaunchToken(), TOKEN, '监听注册失败后退回旧接口');
  } finally { await cleanup(tree); }
});

test('apply：launchToken 在异常场景下绝不抛错（proxy 每请求调用）', async () => {
  const tree = await buildTree({ withAuthenticatedUrl: true });
  try {
    const fn = tree.box.capturedLaunchToken;
    // 让旧接口抛错：proxy 侧必须拿到 ''，而不是异常
    tree.root.get('connection').authenticatedUrl = () => { throw new Error('boom'); };
    assert.doesNotThrow(() => fn());
    assert.equal(fn(), '');
    // 返回非 URL / 无 token 的旧接口
    tree.root.get('connection').authenticatedUrl = () => 'not-a-url';
    assert.equal(fn(), '');
    tree.root.get('connection').authenticatedUrl = () => 'http://x/?token=short';
    assert.equal(fn(), '');
  } finally { await cleanup(tree); }
});
