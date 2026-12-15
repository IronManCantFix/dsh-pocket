// dsh-pocket-nas 插件入口（单包单插件：手机扫码访问 DSH，全在这一个包里）
//
// 设置一级入口「手机访问」：
//   - 局域网二维码：自动显示（代理随插件启动）
//   - 公网二维码：点「开启公网」→ cloudflared 隧道 → 扫码即用，人在外面也能访问
//   - 版本信息：设置页显示当前版本 + GitHub 最新版本 + 更新命令（不自动检测更新）
// 手机看到的界面 = 电脑上的 dsh web，实时同步（WebSocket 透传）。
//
// 注：Web Push 已移除——浏览器推送依赖 Google FCM（Chrome）等境外服务，
// 国内直连被墙，普通用户用不了，且排障成本高。专注扫码同屏这一件事。

import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { writeFile, readFile, mkdir, rm } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { homedir } from 'node:os';
import { randomBytes, randomInt } from 'node:crypto';

import { createPocketService } from './service.mjs';
import { installPocketRpc } from './web-rpc.js';
import { restartHost } from './restart.js';
import { desktopEnvPatchScript, advancedNoticeScript, DEFAULT_INJECT, classifyHost } from './proxy.mjs';
import { lanAuthEnabled, setLanAuthEnabled, lanIpOverride, setLanIpOverride, pinCustom, setPinCustom, frpConfig, setFrpConfig, frpToken, setFrpToken, resetSettings, lanEnabled, setLanEnabled, mobileRightbarEnabled, setMobileRightbarEnabled, proxyPort, trustLocalProxySession } from './settings.mjs';

const name = 'dsh-pocket-nas';
// connection.authentication 是**独立服务**（宿主 super(ctx, 'connection.authentication')），
// 不是 connection 的普通属性。不把它写进 inject，访问 ctx.connection.authentication
// 会直接抛 `cannot get property "connection.authentication" without inject`，
// 而本插件是 required 插件 —— 一次抛错就是整个 DSH 启动失败。
const inject = ['connection', 'webServer', 'connection.authentication'];

const pkgPath = fileURLToPath(new URL('../package.json', import.meta.url));

/**
 * 本插件磁盘上的已安装版本。注意：**不能用 require 缓存**（进程内永远不变），
 * 必须实时读文件——一键更新会改写 package.json，「已更新未重启」靠它识别。
 */
function currentVersion() {
  try {
    return JSON.parse(readFileSync(pkgPath, 'utf8')).version;
  } catch {
    return '0.0.0';
  }
}

/** 进程启动时加载的版本（模块加载瞬间固化；用于识别「磁盘已更新但进程还是旧代码」）。 */
const loadedVersion = currentVersion();

// ---------- GitHub 最新版本（设置页静态展示，不自动检测更新） ----------
// 本插件通过 GitHub Releases 发布（release.yml，不发布 npm），所以「有没有新版本」
// 要看 GitHub 而不是 npm registry。只在设置页打开时由前端主动请求一次（服务端代取，
// 避免浏览器直连 GitHub 被墙/限流/CORS），带 10 分钟缓存；失败静默降级（旧缓存或 null，
// 前端显示「获取失败」），绝不打断设置页其它功能。
const GH_REPO = 'IronManCantFix/dsh-pocket';
let githubLatestCache = null; // { at, version, url, downloadUrl } | null
async function githubLatest({ timeoutMs = 6000 } = {}) {
  if (githubLatestCache && Date.now() - githubLatestCache.at < 10 * 60 * 1000) {
    return githubLatestCache;
  }
  try {
    const res = await fetch(`https://api.github.com/repos/${GH_REPO}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'dsh-pocket-nas' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = await res.json();
    const version = String(body?.tag_name ?? '').replace(/^v/i, '');
    if (!version) throw new Error('missing tag_name');
    githubLatestCache = {
      at: Date.now(),
      version,
      url: String(body?.html_url ?? `https://github.com/${GH_REPO}/releases/latest`),
      // 版本化下载 URL（release.yml 每个版本都上传 dsh-pocket-nas-<版本>.tgz）。
      // 安装/更新用它：URL 带版本号每次不同，pnpm 会真正重新下载；
      // 而 releases/latest 固定 URL 会被 pnpm 按 URL 缓存旧包，导致「装完还是旧版」。
      downloadUrl: `https://github.com/${GH_REPO}/releases/download/v${version}/dsh-pocket-nas-${version}.tgz`,
    };
  } catch {
    return githubLatestCache ?? null; // 失败：旧缓存仍可用；无缓存则前端显示获取失败
  }
  return githubLatestCache;
}

// ---------- 访问密码（issue #13 + #18 + #33） ----------
// 公网与局域网**分开**：各自 8 位数字（自动生成的为 8 位数字；自定义可用 8–64 位
// 英文字母大小写或数字，见 PIN_RE），存本机 $DSH_HOME/dsh-pocket/。
// 公网密码（token）：默认每次开启公网时轮换（旧链接作废）；**用户自定义后不再轮换**；
// 局域网密码（token-lan）：默认手动刷新（设置页按钮）；自定义后刷新会换回随机值。
// 会话保持（issue #33）：登录 cookie 绑定进程级 sessionKey（见 apply）——
// dsh web 重启/更新后 sessionKey 变化 → 手机需重新输入。
// 密码规则（527abba + 230039f）：默认随机 PIN 是 8 位数字；自定义 PIN 放宽到
// 8–64 位英文字母（大小写）或数字——固定密码太长也不至于被暴破。
const PIN_RE = /^[a-zA-Z0-9]{8,64}$/;
function writePinToFile(p, fresh) {
  try {
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, fresh, { mode: 0o600 });
  } catch { /* 忽略 */ }
  return fresh;
}
function readPin(p) {
  try {
    const existing = readFileSync(p, 'utf8').trim();
    if (PIN_RE.test(existing)) return existing;
  } catch { /* 无文件 */ }
  return null;
}
/**
 * 生成 8 位访问 PIN（issue #90）。
 * 必须用 CSPRNG。语言内置的非加密随机数（V8 的 xorshift128+）是可预测的：拿到少量
 * 输出即可还原内部状态并推算后续值——用它生成访问密码，等于把 9×10⁷ 的搜索空间
 * 进一步压缩。`randomInt(min, max)` 上界开区间，取值 10000000..99999999。
 * test/auth-routing.test.js 有源码守卫，禁止这里再出现非加密随机数调用。
 */
function newPin() {
  return String(randomInt(10_000_000, 100_000_000));
}

// --- 公网密码 ---
const tokenRel = join('dsh-pocket', 'token');
function tokenPath() {
  return join(process.env.DSH_HOME ?? join(homedir(), '.dsh'), tokenRel);
}
/** 当前公网访问密码；文件不存在时生成一个。 */
export function getAccessToken() {
  return readPin(tokenPath()) ?? writePinToFile(tokenPath(), newPin());
}
/** 轮换公网密码（开启公网时调用）。用户自定义后不再轮换（尊重自定义值）。 */
export function rotateAccessToken() {
  if (pinCustom('public')) return getAccessToken();
  return writePinToFile(tokenPath(), newPin());
}

// --- 局域网密码（issue #18：局域网与公网分开，手动刷新） ---
const lanTokenRel = join('dsh-pocket', 'token-lan');
function lanTokenPath() {
  return join(process.env.DSH_HOME ?? join(homedir(), '.dsh'), lanTokenRel);
}
/** 当前局域网访问密码；文件不存在时生成一个。 */
function getLanToken() {
  return readPin(lanTokenPath()) ?? writePinToFile(lanTokenPath(), newPin());
}
/** 刷新局域网密码（设置页按钮触发，旧密码立即作废）；换新后清除自定义标记。 */
function refreshLanToken() {
  setPinCustom('lan', false);
  return writePinToFile(lanTokenPath(), newPin());
}
/**
 * 按 Host 分发的访问密码（issue #66：fail closed）。
 * 公网 = classifyHost 判为 public 的 Host（trycloudflare **或用户自建命名隧道的任意固定域名**），
 * 一律校验公网密码；loopback/局域网（私网 IP、.local 等）才走局域网密码——
 * 自建隧道 + 关闭局域网密码不再出现公网裸奔。
 */
export function tokenForHost(host) {
  if (isLanOverrideHost(host)) return getLanToken();
  if (isFrpHost(host)) return getLanToken();
  return classifyHost(host) === 'public' ? getAccessToken() : getLanToken();
}
/**
 * 请求 Host 是否匹配 frp 隧道的服务端地址（NAS 域名）。
 * frp 反向隧道是自建固定域名、走 NAS 反代 HTTPS 入口，用户体验应等价于
 * 局域网访问（用局域网密码/开关），而非公网密码——否则 classifyHost 把它当
 * public 会要求公网密码，与文档（输入局域网密码）矛盾，用户输对密码也进不来。
 *
 * 匹配逻辑：精确匹配 或 Host 以 `.<serverAddr>` 结尾（兼容 NAS 反代用子域名
 * 如 dsh.huangjia.pw 而 frp 配置的是 huangjia.pw 的场景）。
 */
export function isFrpHost(host) {
  const cfg = frpConfig();
  if (!cfg.serverAddr) return false;
  const name = hostNameOnly(host);
  if (!name) return false;
  const addr = cfg.serverAddr.toLowerCase();
  return name === addr || name.endsWith('.' + addr);
}
/** 去掉 Host 的端口（与 classifyHost 一致），用于和手动设置的局域网地址比较。 */
function hostNameOnly(host) {
  let name = String(host ?? '').trim().toLowerCase();
  if (name.startsWith('[')) {
    const end = name.indexOf(']');
    if (end >= 0) name = name.slice(1, end);
  } else {
    name = name.replace(/:\d+$/, '');
  }
  return name;
}
/**
 * 手动局域网地址覆盖匹配（issue #79）：Host 去掉端口后，与 settings.json 里
 * `lanIpOverride` 的精确值、CIDR 网段或 Tailscale/CGNAT 100.64/10 网段比对。
 * 命中 → 该 Host 一律走局域网密码/开关（即使 classifyHost 判为 public）。
 */
export function isLanOverrideHost(host) {
  const override = lanIpOverride();
  if (!override) return false;
  const name = hostNameOnly(host);
  if (!name) return false;
  // 精确匹配
  if (name === override.toLowerCase()) return true;
  // CIDR 匹配（仅 IPv4）
  if (override.includes('/')) {
    try {
      const [net, bits] = override.split('/');
      const mask = ~(2 ** (32 - Number(bits)) - 1);
      const ipToInt = (ip) => ip.split('.').reduce((acc, o) => (acc * 256) + Number(o), 0);
      return (ipToInt(name) & mask) === (ipToInt(net) & mask);
    } catch { /* 忽略 */ }
  }
  // Tailscale/CGNAT 100.64/10 网段（issue #79）
  if (name.startsWith('100.') && /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(name)) return true;
  return false;
}
/**
 * 用户自定义访问密码（issue #33）：公网/局域网各自设置固定的 8–64 位密码
 * （英文字母大小写或数字，527abba + 230039f）。自定义后公网开启时不再自动轮换
 * （rotateAccessToken 见上）。非法输入（少于 8 位、超过 64 位或含字母数字以外
 * 字符）抛错，由 RPC 层转成错误响应。
 */
export function setCustomPin(which, value) {
  const v = String(value ?? '').trim();
  if (!PIN_RE.test(v)) throw new Error('密码必须是 8–64 位英文字母或数字 | PIN must be 8–64 characters (letters and digits only)');
  if (which === 'public') {
    writePinToFile(tokenPath(), v);
    setPinCustom('public', true);
    return v;
  }
  if (which === 'lan') {
    writePinToFile(lanTokenPath(), v);
    setPinCustom('lan', true);
    return v;
  }
  throw new Error('未知密码类型 | unknown PIN kind');
}

/**
 * 恢复出厂设置（设置页底部按钮，672b31b）：清空本机设置 + 重设随机访问密码。
 *
 * 删除 settings.json 与 frp-token → 所有开关回到默认（局域网访问开、访问密码开、
 * 局域网地址自动、公网模式随机、固定域名/Tunnel Token/NAS 配置清空）；公网与局域网
 * 密码都换新随机 8 位值（旧密码立即作废，手机需重新输入）。只动
 * $DSH_HOME/dsh-pocket/ 下的文件，DSH 自身的会话、模型、插件配置不受影响。
 *
 * 注意：调用方应先停掉正在运行的公网隧道与 NAS 反向隧道（RPC 层已处理），
 * 避免重置后仍按旧配置连接。
 * @returns {{accessToken:string, lanToken:string}} 重置后的新密码
 */
export function resetPocketState() {
  resetSettings();
  writePinToFile(tokenPath(), newPin());
  writePinToFile(lanTokenPath(), newPin());
  return { accessToken: getAccessToken(), lanToken: getLanToken() };
}

const restartNoticeRel = join('dsh-pocket', 'restarted.json');
function restartNoticePath() {
  return join(process.env.DSH_HOME ?? join(homedir(), '.dsh'), restartNoticeRel);
}
async function readRestartNotice() {
  try {
    const raw = JSON.parse(await readFile(restartNoticePath(), 'utf8'));
    if (!raw?.at) return null;
    if (Date.now() - raw.at > 30 * 60 * 1000) return null; // 30 分钟后过期
    return raw;
  } catch { return null; }
}
function writeRestartNotice() {
  return mkdir(dirname(restartNoticePath()), { recursive: true })
    .then(() => writeFile(restartNoticePath(), JSON.stringify({ at: Date.now(), pid: process.pid }), 'utf8'));
}
/**
 * 读重启标记并**删除**（一次性消费）：重启后首次打开设置页显示一次「已重启」横幅，
 * 之后不再出现——否则残留文件会让「已重启」一直显示（用户没点重启也误报）。
 */
async function consumeRestartNotice() {
  const notice = await readRestartNotice();
  if (notice) {
    await rm(restartNoticePath(), { force: true }).catch(() => {});
  }
  return notice;
}
/**
 * 自重启。
 * 顺序很重要：先拉起 helper（失败就如实返回，不写标记、不停隧道）→ 停公网隧道
 * （否则孤儿 cloudflared 让旧公网 URL 永活，与「重启即换 URL 作废」的宣传矛盾）→
 * 写重启标记（新进程据此显示一次「已重启」横幅）。
 */
function pocketRestart(service) {
  const result = restartHost();
  if (!result || result.helperPid == null) return result; // helper 都没 spawn 出来 → 失败
  // keepAutoMarker：自重启不是用户主动关闭隧道——旧进程退出只是让旧公网 URL 作废，
  // 用户仍然开着公网访问，新进程必须能自动把隧道拉回来（issue #106）。
  try { service?.stopTunnel({ keepAutoMarker: true }); } catch { /* 忽略 */ }
  writeRestartNotice().catch(() => {});
  return result;
}

/** 执行更新：dsh plugin --profile <p> update dsh-pocket-nas --latest -w（超时保护）。 */
function performUpdate(profile, { timeoutMs = 180_000 } = {}) {
  return new Promise((resolve) => {
    const child = spawn('dsh', ['plugin', '--profile', profile, 'update', 'dsh-pocket-nas', '--latest', '-w'], {
      stdio: ['ignore', 'pipe', 'pipe'],
      // Windows 上裸 spawn('dsh') 解析到无扩展名 POSIX shim → ENOENT；
      // Node 22+ 直接 spawn .cmd 会 EINVAL（CVE-2024-27980），必须走 shell（PR #54）
      shell: process.platform === 'win32',
    });
    let out = '';
    const onData = (c) => { out += String(c); if (out.length > 4000) out = out.slice(-4000); };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    const timer = setTimeout(() => child.kill(), timeoutMs);
    child.once('exit', (code) => {
      clearTimeout(timer);
      resolve({ ok: code === 0, code, output: out.slice(-800) });
    });
    child.once('error', (err) => {
      clearTimeout(timer);
      resolve({ ok: false, error: err.message });
    });
  });
}

/**
 * 上游 launch token 的形态：`encodeBase64Url(randomBytes(32))`，无填充 → 恰好 43 个
 * `[A-Za-z0-9_-]` 字符（dsh-host-authentication-token/src/browser-auth.ts 的
 * SECRET_BYTES = 32 + encodeBase64Url）。这里按「宽松取值、严格校验」处理：
 * 只接受这一形态，避免把别的 entry（例如带 `?foo=bar` 的公开地址）误当 token 注入。
 */
const LAUNCH_TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

/**
 * 从一个 entry URL 里取出可用的 launch token。
 * 上游 `authenticatedUrl(baseUrl)` 返回的是 `<origin>/?token=<43位 base64url>`；
 * 但 entry 也可能来自别的插件（label/url 自定义），所以这里不认 label、只认 URL 形态：
 * 必须是 `token` 查询参数、且恰好一个（上游 authorizeIndex 用 `getAll` 并要求
 * `tokens.length === 1`，多值会被判为非法）。
 * @param {unknown} urlText - entry.url
 * @returns {string} 合法 token，否则空串
 */
export function extractLaunchToken(urlText) {
  try {
    if (typeof urlText !== 'string' || urlText === '') return '';
    const url = new URL(urlText);
    const tokens = url.searchParams.getAll('token');
    if (tokens.length !== 1) return '';
    return LAUNCH_TOKEN_RE.test(tokens[0]) ? tokens[0] : '';
  } catch {
    return '';
  }
}

/**
 * 从 `webserver/entry-url` 的 entries 里挑出 launch token。
 * entries 里同时可能有「dsh web」登录 URL 与别的公开 entry，按 label 认太脆，
 * 因此逐个尝试、取第一个形态合法的；优先 label 明确指向 dsh web 的那条。
 * @param {unknown} entries
 * @returns {string} 合法 token，否则空串
 */
export function pickLaunchTokenFromEntries(entries) {
  if (!Array.isArray(entries)) return '';
  const candidates = entries.filter((e) => e && typeof e === 'object');
  const preferred = candidates.filter((e) => typeof e.label === 'string' && /dsh\s*web/i.test(e.label));
  for (const list of [preferred, candidates]) {
    for (const entry of list) {
      const token = extractLaunchToken(entry.url);
      if (token) return token;
    }
  }
  return '';
}

/**
 * launch token 解析器（issue #77 / #239 / #241）。
 *
 * dsh 0.2.3-alpha.2 起移除 `connection.authenticatedUrl`，token 改由 WebApp 就绪时
 * 经 `webserver/entry-url` 事件下发；事件里的 token 在进程存活期内可重复使用。
 * `resolveLegacyToken` 是老版本 dsh 的回退路径。
 *
 * **纯被动监听有两个失效场景**，都会让 token 一直为空、代理转发时不补 `?token=`，
 * 手机停在「连接到此 Host」登录页：
 *   1. 事件以 WebServer 为 subject 分发，插件没订阅 `{ global: true }` 时按 subject
 *      隔离匹配，监听器收不到（见 apply 里的订阅写法）；
 *   2. 插件加载**晚于** WebApp 就绪，而事件只发生一次，之后再也等不到。这一条无法靠
 *      「微任务里补读 entries」解决——补读只对「同一次 emit 里监听器晚 push」有效，
 *      对「emit 早就发生过了」无效。
 * 因此 getToken() 在缓存为空时**按需主动发起一次事件**取 token——这正是官方
 * `dsh-client-remote-connection` 的 `tokenLoginUrl(baseUrl)` 的做法。
 *
 * 依赖注入（而非直接抓 ctx）便于单元测试；本函数不抛错、不碰 DOM/IO。
 *
 * @param {object} deps
 * @param {() => string} [deps.resolveLegacyToken] - 老版本 DSH 的 token 来源。
 * @param {(entries: Array<object>) => void} [deps.requestEntryUrls] - 主动发起事件取 entries。
 * @param {number} [deps.retryDelayMs] - 主动请求失败后的退避时长（默认 5s）。
 * @param {() => number} [deps.now] - 时钟注入（测试用）。
 * @returns {{ onEntryUrl: (baseUrl: string, entries: Array<object>) => void, getToken: () => string }}
 */
export function createLaunchTokenResolver({
  resolveLegacyToken,
  requestEntryUrls,
  retryDelayMs = 5000,
  now = Date.now,
} = {}) {
  let cached = '';
  let requesting = false;
  let nextAttemptAt = 0;
  // 最近一次事件的 entries 引用：宿主分发事件时各监听器往同一个数组里 push，
  // 个别监听器会晚一步补写，保留引用便于下次取 token 时把补写的条目一并吸收。
  let lastEntries = null;

  const absorb = (entries) => {
    // 用 pickLaunchTokenFromEntries 而不是上游的直接 `searchParams.get('token')`：
    // 保留本 fork 的严格校验（43 位 base64url、token 必须恰好一个），避免把别的
    // 插件的公开 entry（如带 `?foo=bar`）误当 token 注入。上游的 token 形态恒定，
    // 严格校验不会漏取（见 test/launch-token.test.js 的形态断言）。
    const token = pickLaunchTokenFromEntries(entries);
    if (token) cached = token;
  };

  return {
    /** 缓存 entry-url 事件里的 token；多次事件以最后一次为准。 */
    onEntryUrl(_baseUrl, entries) {
      lastEntries = entries ?? null;
      absorb(lastEntries);
    },
    /** 优先返回缓存 token；缓存为空时按需向宿主请求一次，最后回退老版本 API。 */
    getToken() {
      if (lastEntries) absorb(lastEntries);
      if (!cached && !requesting && typeof requestEntryUrls === 'function' && now() >= nextAttemptAt) {
        requesting = true;
        try {
          const entries = [];
          requestEntryUrls(entries);
          lastEntries = entries;
          absorb(entries);
        } catch {
          // 宿主不支持主动发起 entry-url 事件时保持缓存为空，走下面的回退路径。
        } finally {
          requesting = false;
        }
        // 取不到时退避，避免代理每个请求都触发一次事件。
        if (!cached) nextAttemptAt = now() + retryDelayMs;
      }
      if (cached) return cached;
      try {
        const token = resolveLegacyToken?.();
        return typeof token === 'string' ? token : '';
      } catch {
        return '';
      }
    },
  };
}

export function apply(ctx, config = {}, internals = {}) {
  const logger = ctx.logger?.(name) ?? console;
  const dshPort = internals.dshPort ?? ctx.webServer?.port;
  if (!dshPort) {
    logger.error('dsh-pocket: webServer port unavailable — cannot start proxy | 拿不到 dsh web 端口，无法启动代理');
    return () => {};
  }

  // 桌面端环境识别（官方兼容模式，见 desktop 的 plugin-development.md）：
  // 旧判定只认 desktopProfiles / desktopPnpm 两个 ctx 服务，但 dsh-desktop-host
  // 0.2.0-rc.2 起不再提供（改名/移除），导致桌面版被误判为非桌面 → 重启/更新拦截失效
  // （issue #177 / #167：pocketRestart 杀宿主、拉孤儿进程抢端口 EADDRINUSE）。
  // 现改为优先用 Electron 运行时特征（process.versions.electron / ELECTRON_RUN_AS_NODE），
  // 再回退到旧的 ctx 服务名；宿主仍可用 internals.isDesktop 显式下发。
  const isDesktop = internals.isDesktop !== undefined
    ? internals.isDesktop === true
    : Boolean(process.versions.electron)
      || process.env.ELECTRON_RUN_AS_NODE !== undefined
      || ctx.get?.('desktopProfiles') !== undefined
      || ctx.get?.('desktopPnpm') !== undefined;
  if (isDesktop) {
    logger.info('dsh-pocket: DSH Desktop detected — update/restart disabled here | 检测到桌面端环境，更新/重启已关闭');
  }

  // 桌面端 advanced 模式检测（issue #19）：dsh-plugin-desktop 的 mode 配置存在
  // $DSH_HOME/settings.yaml 的 dsh-plugin-desktop 命名空间下。advanced 组合禁用网页版
  // ui-layout、手机页面又拿不到桌面 layout → 手机访问白屏，这里注入覆盖层提示用户切回。
  const desktopAdvanced = isDesktop && (() => {
    try {
      const raw = readFileSync(join(process.env.DSH_HOME ?? join(homedir(), '.dsh'), 'settings.yaml'), 'utf8');
      return /dsh-plugin-desktop\s*:\s*[\s\S]{0,300}?mode\s*:\s*advanced/i.test(raw);
    } catch { return false; }
  })();
  if (desktopAdvanced) {
    logger.warn('dsh-pocket: DSH Desktop advanced mode — phone access unsupported, injecting notice | 桌面端 advanced 模式：手机访问暂不支持，已注入提示');
  }

  // ---- dsh web 浏览器会话 launch token（issue #77；0.2.3-alpha.4 破坏性变更修复）----
  //
  // 上游要求根路径带一次 `?token=<launchToken>` 换 cookie，否则 /api 与 WebSocket 全 401。
  //
  // 0.2.3-alpha.4 之前：`ctx.connection.authenticatedUrl(baseUrl)` 由 connection 服务提供，
  // 直接调用即可。0.2.3-alpha.4 起该方法从 connection 移走（grep 旧路径已为 0 命中），
  // 改由 `@deepseek-ai/dsh-host-authentication-token` 通过 **`webserver/entry-url` 事件**
  // 发布（dsh-web-app 在 announceReady 时 `ctx.emit(ctx.webServer, 'webserver/entry-url',
  // appRootUrl(), entries)`）。
  //
  // 事件以 webServer 实例为 subject，普通监听器受 webServer 隔离影响；上游文档明确
  // 「explicitly global listeners receive every instance」，故 **两种都注册**：
  // 未隔离时普通监听器生效，隔离时 global 监听器兜底。同一次 emit 只会命中其中一条
  // 路径赋值（写入同一份缓存，幂等，重复赋值无害）。
  //
  // 但**只靠监听是不够的**（issue #241）：WebApp 就绪只发一次事件，本插件若加载更晚
  // 就永远等不到。所以解析器在缓存为空时按需主动 `ctx.emit(ctx.webServer,
  // 'webserver/entry-url', ...)` 取一次（与官方 dsh-client-remote-connection 的
  // `tokenLoginUrl(baseUrl)` 同做法），5 秒退避避免每个请求都触发。
  const launchTokenResolver = createLaunchTokenResolver({
    resolveLegacyToken: () => {
      const fn = ctx.connection?.authenticatedUrl;
      if (typeof fn !== 'function') return '';
      const url = new URL(fn.call(ctx.connection, `http://127.0.0.1:${dshPort}`));
      return extractLaunchToken(url.href);
    },
    requestEntryUrls: (entries) => {
      if (!ctx.webServer) return;
      ctx.emit?.(ctx.webServer, 'webserver/entry-url', `http://127.0.0.1:${dshPort}/`, entries);
    },
  });
  // 注册失败（老版本 DSH 没有该事件等）不能影响插件加载：整个注册包在 try/catch 里。
  try {
    ctx.on('webserver/entry-url', launchTokenResolver.onEntryUrl);
    ctx.on('webserver/entry-url', launchTokenResolver.onEntryUrl, { global: true });
  } catch (err) {
    logger.warn(`dsh-pocket: webserver/entry-url listener unavailable — falling back to connection.authenticatedUrl | 监听 entry-url 失败，退回旧接口：${err?.message ?? err}`);
  }

  // 启动 token 状态日志去重（只在状态变化时打一行）。
  let loggedLaunchTokenState = '';

  const service = internals.service ?? createPocketService({
    dshPort,
    // 端口（issue #70）：插件模式优先级 settings.proxyPort > cordis patch config.port > 3081
    port: internals.port ?? config.port ?? (proxyPort() || 3081),
    // 持久化根目录（上游 cab1e24 / issue #121）：真实部署下 DSH 不保证给插件
    // internals.home，若这里只传 undefined，service 会自行回退到 $DSH_HOME，
    // 而 settings.mjs 等又各自独立算一遍同一 base —— 两处独立推导正是 #121
    // 那类「开启时写标记 / 重启后读标记对不上」的根因。这里显式解析一次。
    home: internals.home ?? process.env.DSH_HOME ?? join(homedir(), '.dsh'),
    internals,
    // 隧道自动恢复等后台日志走宿主 ctx.logger：console 输出在 DSH Desktop 里不进日志文件
    log: logger,
    getLanIpOverride: () => lanIpOverride(),
    // 局域网访问总开关（PR #61）：实时读，设置页切一下代理立即拒绝/放行局域网 Host
    lanAccessEnabled: () => lanEnabled(),
    // 桌面端：手机扫码访问的页面缺 dsh-desktop-mode/platform 参数会让 dsh-plugin-desktop
    // client 崩溃（issue #3/#4）。给代理注入「桌面参数补丁」（history.replaceState 补齐参数，
    // 无跳转；compatibility 模式不套桌面布局，避免移动端按钮叠加）。保留默认 polyfill。
    // advanced 模式再加警告覆盖层（issue #19）。
    injectHtml: isDesktop
      ? DEFAULT_INJECT + desktopEnvPatchScript(process.platform) + (desktopAdvanced ? advancedNoticeScript() : '')
      : undefined,
    // 访问密码（issue #13 + #18 + #24 + #33）：公网永远要密码（默认每次开启变新，
    // 用户自定义后不再轮换）；局域网按开关（默认开启；关闭后局域网扫码直连）。
    auth: {
      // sessionKey：进程级随机密钥——登录 cookie 绑定它（会话保持，issue #33）：
      // dsh web 重启/更新后 sessionKey 变化 → 手机需重新输入
      sessionKey: randomBytes(16).toString('hex'),
      getToken: (host) => tokenForHost(host),
      isProtected: (host) => (classifyHost(host) === 'public' && !isLanOverrideHost(host) && !isFrpHost(host) ? true : lanAuthEnabled()),
    },
    // dsh web 浏览器会话启动 token（issue #77 / #239 / #241）：优先取
    // `webserver/entry-url` 事件缓存，缓存为空时按需主动向宿主请求一次；都取不到再
    // 回退老版本 dsh 的 connection.authenticatedUrl。token 每次进程启动都变，所以每次
    // 请求实时取。状态变化时打一行日志（只报长度，不报明文），便于确认取 token 是否成功。
    // 绝不能让这里抛错：lib/proxy.mjs 在每个请求上都调用它（proxy.mjs:853）。
    launchToken: () => {
      let token = '';
      try {
        token = launchTokenResolver.getToken();
      } catch {
        return '';
      }
      try {
        const state = token ? `ready(len=${token.length})` : 'empty';
        if (state !== loggedLaunchTokenState) {
          loggedLaunchTokenState = state;
          logger.info(`dsh-pocket: launch token ${state === 'empty' ? 'unavailable' : 'acquired'} (${state}) | 启动 token 状态：${state}`);
        }
      } catch { /* 日志失败不影响取 token */ }
      return token;
    },
    // 每次公网隧道就绪 → 轮换 8 位密码（旧密码/旧链接立即作废；用户自定义后不轮换）
    onTunnelReady: () => {
      const fresh = rotateAccessToken();
      logger.info('dsh-pocket: public access PIN refreshed | 公网访问密码已更新（自定义密码不受影响）');
      return fresh;
    },
    // NAS 反向隧道（frp）：配置读取（含 token，仅 service 内部使用，RPC 层会过滤）
    getFrpConfig: () => {
      const cfg = frpConfig();
      if (!cfg.serverAddr) return null;
      return { ...cfg, token: frpToken() };
    },
  });

  const disposers = [];
  // 设置页通道注册失败（如 DSH 接口变动）不能让整个插件树挂掉：DSH 会把插件
  // apply 抛错当成 plugin tree failed to load，整个 harness 都起不来（v1.16.x +
  // DSH 0.9.0 的真实事故）。代理/隧道与 RPC 无关，继续跑，只有设置页不可用。
  let disposeRpc = () => {};
  try {
    disposeRpc = installPocketRpc(ctx, {
      service,
      desktop: isDesktop,
      getToken: () => getAccessToken(),
      getLanToken: () => getLanToken(),
      refreshLanToken: () => refreshLanToken(),
      getLanAuthEnabled: () => lanAuthEnabled(),
      setLanAuthEnabled: (on) => setLanAuthEnabled(on),
      getLanEnabled: () => lanEnabled(),
      setLanEnabled: (on) => setLanEnabled(on),
      getMobileRightbarEnabled: () => mobileRightbarEnabled(),
      setMobileRightbarEnabled: (on) => setMobileRightbarEnabled(on),
      getLanIpOverride: () => lanIpOverride(),
      setLanIpOverride: (ip) => setLanIpOverride(ip),
      getPinCustom: (which) => pinCustom(which),
      setCustomPin: (which, value) => setCustomPin(which, value),
      // NAS 反向隧道（frp）：配置读写（RPC 层负责 token 过滤）
      getFrpConfig: () => {
        const cfg = frpConfig();
        return { ...cfg, token: frpToken() };
      },
      setFrpConfig: (patch) => setFrpConfig(patch),
      setFrpToken: (v) => setFrpToken(v),
      runUpdate: internals.runUpdate ?? { currentVersion, perform: performUpdate, loadedVersion: () => loadedVersion },
      // GitHub 最新版本（设置页展示用；测试注入 internals.getGithubLatest 可完全绕开网络）
      getGithubLatest: internals.getGithubLatest ?? (() => githubLatest()),
      // 恢复出厂设置（672b31b）：清空设置文件 + 重设随机密码（RPC 层已先停掉隧道）
      resetPocket: () => resetPocketState(),
      restart: internals.restart ?? (() => pocketRestart(service)),
      restartNotice: internals.restartNotice ?? consumeRestartNotice,
      log: logger,
    });
  } catch (err) {
    logger.error('dsh-pocket: RPC channel setup failed — settings tab disabled | RPC 通道注册失败，设置页不可用: %s', err?.message ?? err);
  }
  disposers.push(disposeRpc);

  // 代理随插件自动启动（局域网二维码开箱即用，零配置）
  void service.startProxy().then((proxy) => {
    logger.info('dsh-pocket: proxy ready on :%d | 局域网代理已就绪', proxy.port);
    // 自动恢复上次开启的公网隧道（DSH 重启后 cloudflared 子进程被杀，issue #11）
    void service.restoreTunnelIfNeeded?.().catch(() => {});
    // 自动恢复上次开启的 NAS 反向隧道（frp）
    void service.restoreFrpIfNeeded?.().catch(() => {});
  }).catch((err) => {
    logger.error('dsh-pocket: proxy start failed | 代理启动失败: %s', err?.message ?? err);
  });

  ctx.effect(() => async () => {
    for (const d of disposers.reverse()) { try { d(); } catch { /* 忽略 */ } }
    await service.dispose();
  }, 'dsh-pocket: stop proxy and tunnel');

  // ---------- 手机/远程浏览器会话放行（可选，默认关闭，需用户显式开启） ----------
  //
  // 背景：宿主把浏览器会话的 launch token 藏在 host-authentication-token 的
  // BrowserAuth 实例内部，**不向任何插件暴露**；它只通过 `webserver/entry-url`
  // 事件分发一次（ANNOUNCED_ROOTS 去重保证每进程只发一次）。插件一旦加载晚于
  // WebApp 就绪，就永远拿不到 token，代理便无法替手机换取宿主会话 ——
  // 表现为手机输入 PIN 后卡在宿主自己的「Connect to this Host」401 页。
  //
  // 解法（不使用伪造 cookie：宿主 cookie 是 HMAC 签名的，密钥拿不到，也伪造不了）：
  // 宿主 WebServer 的准入判定是可扩展的 —— `ctx.bail(this, 'webserver/authorize', …)`
  // 允许插件接管并返回自己的 admission。这里对**来自本机代理**的请求直接放行，
  // 并给一个 owner peer，使手机与桌面端拥有同一份权限。
  //
  // 安全边界（务必仅在本机部署时开启）：
  //   - 只对「源地址是本机 loopback」的请求放行 —— 也就是只信任本机代理转发进来的
  //     流量；外网直连宿主端口不受影响，仍走宿主自身认证。
  //   - 代理那一层仍有独立的访问密码（PIN），局域网访问也仍受 lanAccessEnabled 控制。
  //   - 等同于「本机代理即宿主管理员」，开启后能连到代理 PIN 的人即拥有完整权限。
  // 兼容性守卫：inject 声明本身在老版本 DSH 上可能不成立（没有 connection.authentication
  // 服务），而本插件是 **required** 插件 —— 任何一处未捕获异常都会让整个 DSH 启动失败。
  // 所以这里用 try/catch 读依赖：拿不到就静默降级，绝不拖垮宿主启动。
  let localProxyAuthReady = false;
  try {
    localProxyAuthReady = trustLocalProxySession() === true;
  } catch { localProxyAuthReady = false; }
  if (localProxyAuthReady) {
    let conn = null;
    let authn = null;
    try {
      conn = ctx?.connection;
      authn = conn?.authentication;
    } catch { conn = null; authn = null; }
    if (conn && typeof conn.createPeer === 'function' && authn && typeof authn.register === 'function') {
      // 复用一个长期 owner peer：每次请求都新建会不断累积 scope（泄漏）。
      let ownerPeer = null;
      const getOwnerPeer = () => {
        if (ownerPeer === null) ownerPeer = conn.createPeer({ principal: { kind: 'owner' } });
        return ownerPeer;
      };
      // 判定「这是经本机代理转发进来的请求」。
      //
      // ⚠ 关键（真机踩坑）：`connection.authentication.authenticate(request)` 的入参
      // **没有 `socket` 字段** —— remote-connection 的 readRoot() 只传
      // `{ headers, method, url, signal }`。所以按 socket.remoteAddress 判断会永远拿到
      // undefined、永远返回 false，provider 静默失效（表现：手机仍卡在宿主登录页）。
      //
      // 改用两个可靠信号，任一命中即认为来自本机代理：
      //   1. socket 可用时（authorize 路径会带）看源地址是否 loopback；
      //   2. Host 头——本代理转发前会把 Host 改写成 `127.0.0.1:<upstreamPort>`
      //      （见 lib/proxy.mjs 的 loopbackAuthority），因此 loopback Host 即代理来路。
      const isLoopbackHostHeader = (hostHeader) => {
        if (typeof hostHeader !== 'string') return false;
        let name = hostHeader.trim().toLowerCase();
        if (name.startsWith('[')) {
          const end = name.indexOf(']');
          if (end >= 0) name = name.slice(1, end);
        } else {
          name = name.replace(/:\d+$/, '');
        }
        return name === '127.0.0.1' || name === 'localhost' || name === '::1';
      };
      const isFromLocalProxy = (request) => {
        const socketAddr = request?.socket?.remoteAddress;
        if (typeof socketAddr === 'string') {
          // socket 可信且可用时**只**认它：非 loopback 源一律拒绝，
          // 绝不能因为 Host 头长得像 loopback 就放行（Host 可伪造）。
          const norm = socketAddr.replace(/^::ffff:/, '');
          return norm === '127.0.0.1' || norm === '::1';
        }
        // 只有当调用方**根本没提供 socket**时才退到 Host 头判断 —— 这正是
        // remote-connection readRoot() 的调用形态。此时请求来自宿主内部处理链，
        // 而 Host 已被本代理改写为 loopback（见 lib/proxy.mjs 的 loopbackAuthority）。
        const headers = request?.headers;
        const hostHeader = headers && typeof headers.get === 'function'
          ? headers.get('host')
          : headers?.host;
        return isLoopbackHostHeader(hostHeader);
      };
      try {
        // **必须**接在 connection.authentication 上，而不是 webserver/authorize。
        //
        // 实测结论（真机取证）：宿主的根路径 `/` 由 remote-connection 注册为
        // `auth: "anonymous"` + `resource`。anonymous 在 WebServer 的 authorize()
        // 里直接放行、不进 `webserver/authorize` 的 bail —— 所以挂那个事件
        // **永远不会被调用**（插桩验证：只打了 [install]，一条 [call] 都没有）。
        // 随后 readRoot(request, admitted) 里 admitted 是 undefined，退回
        // `connection.authentication.authenticate(...)`；那个 authenticate 会遍历
        // 所有已注册 provider 并取第一个返回 peer 的。桌面宿主自己也正是靠
        // （out/main/host.js 的 desktop-parent-authentication）以同样方式放行
        // Electron 窗口的。这里注册一个同构 provider，对来自本机代理的请求返回
        // owner peer，从而让手机拿到与桌面端完全一致的会话。
        authn.register({
          authenticate(request) {
            if (!isFromLocalProxy(request)) return undefined;
            return getOwnerPeer();
          },
        });
        ctx.effect(() => () => {
          try { ownerPeer?.dispose?.(); } catch { /* 忽略 */ }
          ownerPeer = null;
        }, 'dsh-pocket: dispose local proxy owner peer');
        logger.warn('dsh-pocket: local proxy sessions bypass host authentication (trustLocalProxySession=true) | 已开启本机代理会话放行：经代理的手机/远程浏览器将获得与桌面端相同的权限');
      } catch (err) {
        logger.warn(`dsh-pocket: cannot register local proxy authentication provider — remote browsers stay on host auth | 无法注册会话放行认证源：${err?.message ?? err}`);
      }
    } else {
      logger.warn('dsh-pocket: connection.authentication unavailable — trustLocalProxySession ignored | 宿主不支持认证注册，会话放行未生效');
    }
  }
}

export { name, inject, readRestartNotice, consumeRestartNotice };
