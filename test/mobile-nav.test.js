// 抽屉点击规则（client/mobile/nav-targets.mjs + MobileNavOverlay.tsx）。
// 没有 DOM 可用，所以判定逻辑是纯函数：用一个只有 closest() 的桩元素喂进去。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const {
  DRAWER_SELECTOR,
  MODAL_DIALOG_SELECTOR,
  TOGGLE_SELECTOR,
  NAV_TARGETS,
  NAV_EXCLUDE,
  OVERLAY_SELECTOR,
  navTargetFor,
  isOverlayTap,
} = await import('../client/mobile/nav-targets.mjs');

/**
 * 造一个只实现 closest() 的桩元素。hits 传**单个**选择器；closest() 收到的
 * 是逗号连接的复合选择器时按真实语义拆开逐条比对（命中任意一条即命中）。
 */
const stub = (...hits) => {
  const el = {
    closest: (sel) => {
      const parts = String(sel)
        .split(',')
        .map((s) => s.trim());
      return hits.some((h) => parts.includes(h)) ? el : null;
    },
  };
  return el;
};

test('导航选择器覆盖当前与旧一代侧边栏的行类名', () => {
  // 当前侧边栏（qDHVXG_ 区块 / YDXeBa_ 行）
  assert.match(NAV_TARGETS, /sessionRow/, '当前侧边栏的会话行 YDXeBa_sessionRow');
  // 旧一代侧边栏（_searchResultRow_ / _searchResultWorkspace_）
  assert.match(NAV_TARGETS, /searchResultRow/);
  assert.match(NAV_TARGETS, /searchResultWorkspace/);
  assert.match(NAV_TARGETS, /newSession/);
  assert.match(NAV_TARGETS, /data-dsh-taskboard-entry/);
  assert.match(NAV_TARGETS, /data-dsh-ssh-entry/);
  assert.match(NAV_TARGETS, /data-mobile-nav="files"/);
  assert.match(NAV_EXCLUDE, /sessionRow/, '行内 kebab 按钮');
});

test('工作区行（projectRow）按折叠开关处理，不算导航 —— issue #72', () => {
  // YDXeBa_projectRow 实测是折叠/展开：aria-expanded 来回翻、会话列表显隐，
  // 工作区本身不变。把它当导航会在每次展开工作区时把抽屉关掉。
  assert.doesNotMatch(NAV_TARGETS, /projectRow/);
  assert.equal(navTargetFor(stub('[class*="projectRow"]')), null);
});

test('会话行算导航，行内的 kebab 按钮不算', () => {
  assert.notEqual(navTargetFor(stub('[class*="sessionRow"]')), null);
  assert.notEqual(navTargetFor(stub('[class*="newSession"]')), null);
  assert.notEqual(navTargetFor(stub('[data-mobile-nav="files"]')), null);
  // NAV_EXCLUDE 就是 '[class*="sessionRow"] button'：行内 kebab 命中它优先
  assert.equal(navTargetFor(stub('[class*="sessionRow"] button')), null);
  assert.equal(
    navTargetFor(stub('[class*="sessionRow"] button', '[class*="sessionRow"]')),
    null,
    'kebab 同时命中行本身时，NAV_EXCLUDE 优先',
  );
});

test('空目标 / 非元素目标安全降级', () => {
  assert.equal(navTargetFor(null), null);
  assert.equal(navTargetFor(undefined), null);
  assert.equal(navTargetFor({}), null, '没有 closest 方法的对象不该抛错');
  assert.equal(isOverlayTap(null), false);
  assert.equal(isOverlayTap({}), false);
});

test('浮层内的点击被识别为 overlay（不该关抽屉）—— issue #72', () => {
  assert.match(OVERLAY_SELECTOR, /role="menu"/);
  assert.match(OVERLAY_SELECTOR, /role="listbox"/);
  assert.match(OVERLAY_SELECTOR, /role="dialog"/);
  assert.equal(isOverlayTap(stub('[role="menu"]')), true);
  assert.equal(isOverlayTap(stub('[data-radix-popper-content-wrapper]')), true);
  // 抽屉里的普通行、页面空白处都不是浮层
  assert.equal(isOverlayTap(stub('[class*="sessionRow"]')), false);
  assert.equal(isOverlayTap(stub()), false);
});

test('选择器常量与 MobileNavOverlay 的用法保持一致', () => {
  const src = readFileSync(new URL('../client/mobile/MobileNavOverlay.tsx', import.meta.url), 'utf8');
  assert.equal(DRAWER_SELECTOR, '[data-mobile-nav="frame"] [class*="_sidebarCol"]');
  assert.equal(TOGGLE_SELECTOR, '[data-mobile-nav="toggle"], [data-sidebar-opener]');
  assert.ok(
    src.includes("document.querySelector<HTMLElement>(DRAWER_SELECTOR)"),
    '抽屉查询应复用 DRAWER_SELECTOR，避免与 CSS 里的选择器漂移',
  );
  assert.ok(src.includes('isOverlayTap(target)'), '点抽屉外的处理必须先豁免浮层（issue #72）');
  assert.ok(
    src.includes("event.pointerType !== 'touch'"),
    '触摸导航路径必须限定在 touch/pen，桌面鼠标不能受影响',
  );
  assert.ok(
    src.includes("attributeFilter: ['aria-selected']"),
    '触摸会话行必须等 aria-selected 变化后再关闭抽屉（上游 80b9d16 / issue #85）',
  );
  assert.ok(
    src.includes('pendingTouchRow !== null') && src.includes('&& isPendingTouchClick(event)'),
    '只有与待完成触摸位置/能力匹配的 click 才能绕过立即关闭，不能误伤鼠标',
  );
  assert.ok(
    src.includes('navClickArrived && selectedRow !== null && selectedRow !== selectedRowAtArm'),
    '必须等真实 click 到达且选中行变化，不能依赖可能被卸载或同名的旧 row',
  );
  assert.ok(
    src.includes("row.getAttribute('aria-selected') === 'true'"),
    '点击已选中会话时没有选择变化，必须直接关闭抽屉',
  );
  assert.ok(
    !src.includes("dispatchEvent(new MouseEvent('click'"),
    '不能再向 pointerup 保存的旧 DOM target 延迟补发 click（该节点已脱离 React 事件树）',
  );
  assert.ok(
    !/\[class\*="sessionRow"\],?\s*\[class\*="searchResultRow"\]/.test(src),
    '行选择器应集中在 nav-targets.mjs，组件里不要再内联一份',
  );
});

test('打包产物里带上抽屉规则的关键字', () => {
  const bundle = readFileSync(new URL('../client/client.js', import.meta.url), 'utf8');
  // client/client.js 是 esbuild 产物，跑测试前需先 npm run build:client
  for (const needle of ['sessionRow', 'searchResultWorkspace', 'role="menu"', 'pointerType']) {
    assert.ok(bundle.includes(needle), `打包产物缺少 "${needle}" —— 先跑 npm run build:client`);
  }
});

// ---------- 批次 1 其余移动端移植的守护测试 ----------

test('iOS 聚焦输入不再强制放大（8d5b3fa）：窄屏强制 16px 最小字号', () => {
  // iOS Safari 在聚焦 fontSize < 16px 的输入框时会把整页放大且不回弹；
  // 本 fork 的输入框内联 fontSize 只有 13–14px，必须在窄屏用 !important 顶到 16px。
  const css = readFileSync(new URL('../client/mobile/mobile.css.ts', import.meta.url), 'utf8');
  assert.ok(css.includes('max-width: 1024px'), '恢复规则要限定窄屏，桌面端保持紧凑字号');
  assert.ok(css.includes('font-size: 16px !important'), '必须用 16px !important 压过内联字号');
  assert.ok(css.includes('[contenteditable="true"]'), 'contenteditable 同样会触发 iOS 放大');
});

test('抽屉层级压过 dsh-web-ui-all 全屏遮罩（88605d9 / issue #67）', () => {
  const css = readFileSync(new URL('../client/mobile/mobile.css.ts', import.meta.url), 'utf8');
  assert.ok(css.includes('z-index: 1200 !important'), '抽屉要抬到 1200（对方的 1100/1050/1000 之上）');
  assert.ok(
    css.includes('[data-mobile-nav="frame"][data-mobile-nav="frame"]:not([data-sidebar-collapsed])::after'),
    '要用重复属性选择器提高特异性，稳定压过对方同特异性的遮罩规则',
  );
  assert.ok(css.includes('content: none !important'), '必须把对方 ::after 全屏遮罩关掉，否则点击被吃掉');
});

// ---------- 上游 7209de8 / 5c56d24 / f2e60b0 移植的守护测试 ----------

test('手机端模型设置加载失败改引导提示（上游 5ab2ad4）', () => {
  // 手机侧本就不支持改模型设置，上游 dsh-web 的原始报错文案只会吓到用户；
  // 窄屏下就地把报错替换成「去电脑端修改」的引导。仅手机生效，桌面端不动。
  const src = readFileSync(new URL('../client/mobile/mobile-apply.tsx', import.meta.url), 'utf8');
  assert.ok(src.includes("'加载提供方目录失败'"), '要认上游 dsh-web 的中文报错文案');
  assert.ok(
    src.includes("'Settings are unavailable in this browser'"),
    '英文界面下同一报错也要覆盖',
  );
  assert.ok(src.includes('dshpModelNotice'), '要有幂等标记，避免 observer 反复改写同一节点');
  assert.ok(src.includes('findDeepest'), '要取最深节点，不能把外层容器整块清掉');
  assert.ok(src.includes('if (!narrow.matches) return'), '必须限定窄屏，桌面端不受影响');
});

test('手机端右边栏默认显示，设置关闭后隐藏稳定 header corner 入口（上游 d2e0b46 / issue #122）', () => {  const css = readFileSync(new URL('../client/mobile/mobile.css.ts', import.meta.url), 'utf8');
  const apply = readFileSync(new URL('../client/mobile/mobile-apply.tsx', import.meta.url), 'utf8');
  assert.ok(
    css.includes('body[data-dsh-pocket-mobile-rightbar="off"] [data-conversation-header-corner]'),
    '仅在用户关闭设置时隐藏官方右栏入口',
  );
  assert.ok(
    !css.includes('[data-phase] header > :first-child > :last-child'),
    '不能依赖标题栏子元素顺序隐藏右栏入口（新版该位置就是原生右边栏入口）',
  );
  assert.ok(apply.includes('POCKET_ENDPOINTS.status'), '移动端启动时读取持久化设置');
  assert.ok(apply.includes('MOBILE_RIGHTBAR_EVENT'), '设置切换后立即同步右栏入口');
});

test('composer 弹层吸附为视口底部 sheet（上游 7209de8 / issue #88）', () => {
  // 模型下拉与 / 命令面板都是 scrollBody(overflow:hidden) 内的 position:absolute，
  // 手机上会被滚动容器拦腰裁掉。必须 fixed 吸附到视口 + 安全区，才能完整显示。
  const css = readFileSync(new URL('../client/mobile/mobile.css.ts', import.meta.url), 'utf8');
  assert.ok(
    css.includes('[class$="_root"]:has(> [aria-haspopup="menu"]) > [role="menu"]'),
    '模型下拉要用稳定结构选择器命中',
  );
  assert.ok(css.includes('[class$="_card"]:has(> [class$="_search"])'), '/ 命令面板同样要吸附');
  assert.ok(css.includes('max-height: min(65dvh, 480px) !important'), '要有 dvh 上限与内部滚动');
  assert.ok(css.includes('env(safe-area-inset-bottom'), '底部要避开手势条');
});

test('composer 底栏用稳定 card 标记并在 360px 视口保持单行（上游 5c56d24）', () => {
  const css = readFileSync(new URL('../client/mobile/mobile.css.ts', import.meta.url), 'utf8');
  assert.ok(css.includes('[data-composer-card="true"] > [class$="_row"]'));
  assert.ok(css.includes('flex-wrap: nowrap !important'));
  assert.ok(
    !css.includes('[class*="_card"]:has(textarea) > :last-child'),
    '会话 composer 底栏不能再依赖 textarea（编辑器已改 contenteditable）',
  );
});

test('统计行只从 composer.dock 标记，不误标 contenteditable composer 根节点（上游 5c56d24）', () => {
  const src = readFileSync(new URL('../client/mobile/mobile-apply.tsx', import.meta.url), 'utf8');
  assert.ok(
    src.includes('[data-slot="conversation.composer.dock"] [class$="_root"]'),
    '统计行必须限定在 DSH 的 conversation.composer.dock 稳定插槽内',
  );
  assert.ok(
    !src.includes("document.querySelectorAll('[data-phase] [class$=\"_root\"]')"),
    '不能扫描 composer 内所有 *_root；新版编辑器是 contenteditable，会让 composer 根误命中',
  );
  // 本 fork 额外保留的 button 守卫（上游没有），移植时不能丢。
  assert.ok(
    src.includes("root.querySelector('button') !== null"),
    'fork 自己的 input dock 误判守卫必须保留',
  );
});

test('侧边栏打开时弹出 aria-modal 弹窗会自动收起，不再卡死（上游 f2e60b0 / issue #99）', () => {
  const src = readFileSync(new URL('../client/mobile/MobileNavOverlay.tsx', import.meta.url), 'utf8');
  assert.ok(
    src.includes("node.matches('[aria-modal=\"true\"]')"),
    '要监听新出现的 aria-modal 节点',
  );
  assert.ok(
    src.includes('observer.observe(document.documentElement, { childList: true, subtree: true })'),
    '观察点挂在 documentElement 上，覆盖 portal 到 body 之外的弹窗',
  );
});

test('抽屉收起时不残留窄条：位移用视口宽度 + 兜底隐藏（真机反馈）', () => {
  // 真机现象：装了第三方侧边栏插件时，translateX(-110%) 的百分比基准是抽屉
  // **自身宽度**（width:max-content），该宽度可能算成折叠 rail 的 ~20–40px，
  // 于是只移出几十像素，左侧残留一条带图标的窄条挡住对话。
  const css = readFileSync(new URL('../client/mobile/mobile.css.ts', import.meta.url), 'utf8');
  // 注意：断言只针对**声明本体**，不针对注释 —— 注释里会引述旧写法作对比，
  // 因此先剥掉 /* … */ 注释块再检查。
  const drawerRule = css
    .slice(
      css.indexOf('[data-mobile-nav="frame"] [class*="_sidebarCol"] {'),
      css.indexOf('[data-mobile-nav="frame"]:not([data-sidebar-collapsed]) [class*="_sidebarCol"]'),
    )
    .replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(drawerRule.length > 0, '切出的抽屉规则不能为空（否则断言会假通过）');
  assert.ok(
    drawerRule.includes('transform: translateX(-100vw)'),
    '收起态必须用视口宽度位移，不能依赖抽屉自身宽度',
  );
  assert.ok(
    !drawerRule.includes('translateX(-110%)'),
    '规则本体不能再用自身宽度百分比位移（第三方侧边栏下会残留窄条）',
  );
  // B 兜底：收起态隐藏该列；必须用 visibility 而非 display，否则列脱离网格会让
  // 第 2/3 列的显式 grid-column 错位（issue #5 的教训）。
  assert.ok(
    css.includes('[data-mobile-nav="frame"][data-sidebar-collapsed] [class*="_sidebarCol"]'),
    '收起态要有兜底隐藏规则',
  );
  assert.ok(
    /\[data-mobile-nav="frame"\]\[data-sidebar-collapsed\] \[class\*="_sidebarCol"\] \{\s*visibility: hidden/.test(css),
    '兜底要用 visibility: hidden（display:none 会使列脱离网格导致错位）',
  );
  // 展开态仍须可见：两条规则互斥（有/无 data-sidebar-collapsed）。
  assert.ok(
    css.includes('[data-mobile-nav="frame"]:not([data-sidebar-collapsed]) [class*="_sidebarCol"]'),
    '展开态规则必须保留（含 transform:none 的定位语义）',
  );
});

test('DSH 0.2.2 自带抽屉：按类名定位 AppFrame 列，不再依赖子元素序号', () => {
  const css = readFileSync(new URL('../client/mobile/mobile.css.ts', import.meta.url), 'utf8');
  const nav = readFileSync(new URL('../client/mobile/nav-targets.mjs', import.meta.url), 'utf8');
  // 0.2.2 的 AppFrame 在窄屏开启自带抽屉（.frame[data-sidebar-drawer]），并在
  // frame 里插入 div[data-sidebar-mask] 作为第一个子元素。位置选择器因此整体
  // 错位：> :first-child 命中遮罩、> :nth-child(2) 命中侧边栏列，主内容列留在
  // 0px 的第 2 轨 —— 手机上整个会话界面消失，只剩左侧栏/背景。
  // 必须用**后代**选择器：DSH Desktop 的 dsh-desktop-client-ui 占用
  // desktop.mode.content 槽，把主/右两列包进一层 display:contents wrapper，
  // centerCol 因此不是 frame 的直接子节点（真机实测，见下方 #206 用例）。
  assert.ok(
    /\[data-mobile-nav="frame"\]\s+\[class\*="_centerCol"\]\s*\{[^}]*grid-column:\s*1\s*!/.test(css),
    '主内容列必须按类名（_centerCol）拉回第 1 轨，不能按子元素序号',
  );
  assert.ok(
    /\[data-mobile-nav="frame"\]\s+\[class\*="_sidebarCol"\]\s*\{[^}]*position:\s*absolute\s*!/.test(css),
    '抽屉列必须按类名（_sidebarCol）定位，不能按 :first-child',
  );
  assert.ok(
    !/\[data-mobile-nav="frame"\]\s*>\s*\[class\*="_(?:centerCol|sidebarCol)"\]/.test(css),
    '列定位不能加 `>`：Desktop 槽位 wrapper（display:contents）会让直接子选择器失配',
  );
  assert.ok(
    !/\[data-mobile-nav="frame"\]\s*>\s*:nth-child\(2\)/.test(css),
    '不能再出现按序号定位主内容列的规则（0.2.2 会错位到侧边栏列）',
  );
  assert.ok(
    !/\[data-mobile-nav="frame"\]\[?[^\s>]*\]?\s*>\s*:first-child\s*\{/.test(css),
    '不能再出现按 :first-child 定位抽屉的规则（0.2.2 首个子元素是遮罩）',
  );
  // 宿主自带遮罩会二次 toggle：必须摘掉，只留插件自己的 backdrop。
  assert.ok(
    /\[data-mobile-nav="frame"\]\s+\[data-sidebar-mask\]\s*\{\s*display:\s*none/.test(css),
    '必须隐藏宿主 0.2.2 自带的 [data-sidebar-mask]',
  );
  // 宿主自带开抽屉按钮时让位，避免三个入口重叠。
  assert.ok(
    css.includes(':has([data-sidebar-opener]) [data-mobile-nav="toggle"]'),
    '有 [data-sidebar-opener] 时要隐藏插件自绘的 toggle',
  );
  // 抽屉本体 / 开关常量同步到类名与官方 opener。
  assert.match(nav, /DRAWER_SELECTOR = '\[data-mobile-nav="frame"\] \[class\*="_sidebarCol"\]'/);
  assert.match(nav, /TOGGLE_SELECTOR = '\[data-mobile-nav="toggle"\], \[data-sidebar-opener\]'/);
});

test('body 级 portal 浮层必须高于抽屉，否则抽屉里的「更多」菜单看不见 —— issue #88', () => {
  const css = readFileSync(new URL('../client/mobile/mobile.css.ts', import.meta.url), 'utf8');
  // DSH 的 Menu / Tooltip 把浮层 createPortal 到 document.body，和抽屉不在
  // 同一个层叠上下文里，只能靠 z-index 比大小（Menu/Tooltip 都是 1100，抽屉 1200）。
  const drawerZ = Number(
    css.slice(css.indexOf('[class*="_sidebarCol"] {')).match(/z-index:\s*(\d+)\s*!/)[1],
  );
  const portalRule = css.match(
    /body\s*>\s*\[role="menu"\][\s\S]{0,400}?\{[^}]*z-index:\s*(\d+)\s*!/,
  );
  assert.ok(portalRule, '缺少把 body 级 [role="menu"] 抬到抽屉之上的规则');
  const portalZ = Number(portalRule[1]);
  assert.ok(portalZ > drawerZ, `浮层 z-index ${portalZ} 必须高于抽屉 ${drawerZ}`);
  assert.ok(portalZ < 9999, `浮层 z-index ${portalZ} 不该盖住视口级 banner/toast（9999）`);
  // Tooltip 气泡 / toast 同样是 body 级 portal，也要一起抬。
  assert.ok(
    /body\s*>\s*\[role="tooltip"\]/.test(css) && /body\s*>\s*\[data-portal\]/.test(css),
    'Tooltip 的 portal 气泡（[role="tooltip"] / [data-portal]）要一起抬',
  );
  assert.ok(/body\s*>\s*\[role="alert"\]/.test(css), 'toast（[role="alert"]）也要抬到抽屉之上');
  // 只抬 body 的直接子元素：被 portal 进抽屉内部的浮层要保持自己的层叠上下文。
  assert.ok(
    !/\[data-mobile-nav="frame"\]\s+\[role="menu"\]/.test(css),
    '不要在抽屉内部再抬一次 [role="menu"]（会顶掉抽屉内对话框的层级）',
  );
});

test('body 级模态层必须高于抽屉，否则展开的侧边栏会挡住「设置」窗口', () => {
  const css = readFileSync(new URL('../client/mobile/mobile.css.ts', import.meta.url), 'utf8');
  const drawerZ = Number(
    css.slice(css.indexOf('[class*="_sidebarCol"] {')).match(/z-index:\s*(\d+)\s*!/)[1],
  );
  const modalRule = css.match(
    /body\s*>\s*\[role="presentation"\][\s\S]{0,400}?\{[^}]*z-index:\s*(\d+)\s*!/,
  );
  assert.ok(modalRule, '缺少把 body 级模态层（设置面板 / Modal）抬到抽屉之上的规则');
  const modalZ = Number(modalRule[1]);
  assert.ok(modalZ > drawerZ, `模态层 z-index ${modalZ} 必须高于抽屉 ${drawerZ}`);
  assert.ok(modalZ < 9999, `模态层 z-index ${modalZ} 不该盖住视口级 banner/toast（9999）`);
  // 菜单层要高于模态层，设置面板里的下拉才能盖住面板本身。
  const portalZ = Number(
    css.match(/body\s*>\s*\[role="menu"\][\s\S]{0,400}?\{[^}]*z-index:\s*(\d+)\s*!/)[1],
  );
  assert.ok(portalZ > modalZ, `菜单层 ${portalZ} 必须高于模态层 ${modalZ}`);
  assert.ok(
    /body\s*>\s*\[role="dialog"\]\[aria-modal="true"\]/.test(css),
    'body 级 [role="dialog"][aria-modal="true"]（账号平台浮层）要一起抬',
  );
});

// DSH 0.2.3-alpha.4 起 useDocumentPortal() 在 body 下插了一层
// div[data-document-portal]（display:contents），真正的 overlay / menu 是**它的子元素**。
// 于是上面那些 `body > [role="presentation"]` 直接子选择器全部落空 → 模态层退回官方
// z-index:1000 → 被 1200 的抽屉盖住（真机表现：「弹窗挤在左侧栏」）。
// 旧断言只检查「旧选择器字符串存在」，所以这条回归**测不出来**；这里补上 wrapper 分支。
test('0.2.3-alpha.4 的 [data-document-portal] wrapper 内层也要抬到抽屉之上', () => {
  const css = readFileSync(new URL('../client/mobile/mobile.css.ts', import.meta.url), 'utf8');
  const drawerZ = Number(
    css.slice(css.indexOf('[class*="_sidebarCol"] {')).match(/z-index:\s*(\d+)\s*!/)[1],
  );
  // 逐个 portal 层都要有 wrapper 分支，且 z-index 与旧分支一致（新旧宿主并存）。
  for (const [label, sel] of [
    ['模态层', '\\[role="presentation"\\]:has\\(\\[aria-modal="true"\\]\\)'],
    ['dialog 模态层', '\\[role="dialog"\\]\\[aria-modal="true"\\]'],
    ['菜单层', '\\[role="menu"\\]'],
    ['listbox 层', '\\[role="listbox"\\]'],
    ['tooltip 层', '\\[role="tooltip"\\]'],
    ['alert（toast）层', '\\[role="alert"\\]'],
  ]) {
    const re = new RegExp(
      `body\\s*>\\s*\\[data-document-portal\\]\\s*>\\s*${sel}[\\s\\S]{0,400}?\\{[^}]*z-index:\\s*(\\d+)\\s*!`,
    );
    const hit = css.match(re);
    assert.ok(hit, `${label}缺少 [data-document-portal] wrapper 分支 —— 0.2.3-alpha.4 下会落空`);
    assert.ok(
      Number(hit[1]) > drawerZ,
      `${label}的 wrapper 分支 z-index ${hit[1]} 必须高于抽屉 ${drawerZ}`,
    );
  }
});

// 旧代码用位置链识别设置面板：
//   [aria-modal="true"]:has(> :first-child > :last-child > button):not(:has([role="navigation"]))
// 0.2.3-alpha.4 的 SettingsPanel 子元素是 navTitle(纯文本叶子) → nav → header → options，
// 于是 `> :first-child > :last-child` 落到 navTitle 的**不存在的子元素** → 链恒假（漏判）；
// 而导出对话框的 content > :last-child 是含关闭按钮的 header → 链反而命中（误伤，
// 把整段移动端 sheet 样式糊到导出卡片上）。两个方向都错，必须换成稳定锚点。
test('设置面板不得再用 :first-child > :last-child > button 位置链（0.2.3-alpha.4 下失效且误伤）', () => {
  const raw = readFileSync(new URL('../client/mobile/mobile.css.ts', import.meta.url), 'utf8');
  // 注释里会引用旧链作为历史说明，所以先剥掉注释再匹配真正的规则文本。
  const css = raw.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(
    !/:first-child\s*>\s*:last-child\s*>\s*button/.test(css),
    '位置链 :first-child > :last-child > button 在 0.2.3-alpha.4 下既漏判设置面板、'
    + '又误伤导出对话框，请改用 [role="dialog"][aria-modal="true"][data-shortcut-modal="settings"]',
  );
  assert.ok(
    /\[role="dialog"\]\[aria-modal="true"\]\[data-shortcut-modal="settings"\]/.test(css),
    '设置面板必须用官方显式锚点 data-shortcut-modal="settings"（跨构建稳定，且天然排除导出对话框）',
  );
});

// 嵌套 :has()（`:has(> X:has(> Y))`）是规范非法：CSS 解析器会**静默丢弃整条规则**
// （Chromium 158 实测 CSS.supports('selector(...)') = false，querySelectorAll 抛
// SyntaxError）。旧代码的 `:has(> [aria-modal="true"]:has(...)) > :first-child`
// 正属此类 —— 写在那里但从未生效。这条守住「别再写回去」。
test('CSS 不得出现嵌套 :has()（规范非法，整条规则会被解析器丢弃）', () => {
  const raw = readFileSync(new URL('../client/mobile/mobile.css.ts', import.meta.url), 'utf8');
  const css = raw.replace(/\/\*[\s\S]*?\*\//g, '');
  // 在 :has( ... ) 的括号内再出现一次 :has( 即为嵌套。
  const nested = [];
  const re = /:has\(/g;
  let m;
  while ((m = re.exec(css)) !== null) {
    let depth = 1;
    let i = m.index + m[0].length;
    for (; i < css.length && depth > 0; i++) {
      if (css.startsWith(':has(', i)) { nested.push(css.slice(m.index, i + 5)); break; }
      if (css[i] === '(') depth += 1;
      else if (css[i] === ')') depth -= 1;
    }
  }
  assert.deepEqual(
    nested,
    [],
    `发现嵌套 :has()（规范非法，规则会被静默丢弃）：${nested.join(' | ')}`,
  );
});

// 「手机访问」全屏配置页（client/mobile/MobilePhoneAccess.tsx）。
// 它是**页面级**视图：铺满视口、portal 到 document.body、脱离抽屉的层叠上下文。
// 真机验证（Chromium 158 + 0.2.3-alpha.4 真实 DOM）暴露过一个具体缺陷：
// 配置页带 role="dialog"/aria-modal="true"（无障碍语义，不该为绕开样式而摘掉），
// 于是被「导出对话框不得溢出视口」那条 max-width: calc(100vw - 32px) 一并命中
// → 铺满视口的全屏页被压成 100vw-32，左右各露出 16px 底层界面。
// 这条守住「页面级浮层必须排除在居中小卡片的宽度约束之外」。
test('手机访问配置页：铺满视口、在 body 下、且不受「导出小卡片」宽度约束', () => {
  const css = readFileSync(new URL('../client/mobile/mobile.css.ts', import.meta.url), 'utf8');
  const src = readFileSync(new URL('../client/mobile/MobilePhoneAccess.tsx', import.meta.url), 'utf8');

  // 1) 页面级容器：position:fixed + inset:0 + 撑满视口
  const pageRule = css.match(/\[data-mobile-nav="phone-access"\]\s*\{([^}]*)\}/);
  assert.ok(pageRule, '缺少 [data-mobile-nav="phone-access"] 的页面级容器规则');
  assert.match(pageRule[1], /position:\s*fixed/, '配置页必须是 fixed 页面级层');
  assert.match(pageRule[1], /inset:\s*0/, '配置页必须铺满视口');
  assert.match(pageRule[1], /width:\s*100%/, '配置页宽度必须是 100%');
  assert.match(pageRule[1], /height:\s*100dvh/, '用 100dvh：手机地址栏收放时 100vh 会切掉底部按钮');
  // 层级：高于抽屉（1200），与宿主模态层同档（1210）
  assert.match(pageRule[1], /z-index:\s*1210\s*!important/, '配置页 z-index 必须是 1210（高于抽屉 1200）');

  // 2) 「导出小卡片」的宽度约束必须排除配置页，否则全屏页被压窄
  const exportRule = css.match(
    /\[aria-modal="true"\][^{]*:not\(\[data-shortcut-modal="settings"\]\)[^{]*\{[^}]*max-width:\s*calc\(100vw - 32px\)/,
  );
  assert.ok(exportRule, '缺少「导出对话框不得溢出视口」的宽度约束规则');
  assert.ok(
    /\[aria-modal="true"\][^{]*:not\(\[data-shortcut-modal="settings"\]\):not\(\[data-mobile-nav="phone-access"\]\)/.test(css),
    '导出小卡片的 max-width 约束必须显式排除配置页，否则全屏页被压成 100vw-32（真机复现过）',
  );

  // 3) 必须 portal 到 document.body —— 否则被困在抽屉的层叠上下文里（z-index 只对内有效）
  assert.match(src, /createPortal|portal\(/, '配置页必须 portal，不能原地渲染在抽屉 DOM 内');
  assert.match(src, /document\.body/, '配置页的 portal 容器必须是 document.body');
  // portal 失败时要有降级，不能因为拿不到 react-dom 就让整个 slot 崩掉
  assert.match(src, /createPortal === null \? node : createPortal/, 'createPortal 取不到时要降级为原地渲染，而不是抛错');

  // 4) 抽屉的三条守卫都要豁免它（漏一条：点开配置页会被抽屉一起收走）
  const overlay = readFileSync(new URL('../client/mobile/MobileNavOverlay.tsx', import.meta.url), 'utf8');
  const guards = [...overlay.matchAll(/pageViewOwnsScreen\(\)/g)].length;
  assert.ok(guards >= 3, `抽屉守卫要豁免配置页（Escape / 外部点击 / aria-modal 观察器），实测只接入了 ${guards} 处`);
  assert.match(
    overlay,
    /node\.querySelector\(PHONE_ACCESS_SELECTOR\)\s*!==\s*null/,
    'aria-modal 观察器要同时查「新增节点自己」和「子树里含一个」——'
    + '配置页 portal 进 [data-document-portal] wrapper 后，新增节点往往是那层 wrapper',
  );
});

test('会话头部放不下时横向滚动，而不是让 chip 互相压盖', () => {
  const css = readFileSync(new URL('../client/mobile/mobile.css.ts', import.meta.url), 'utf8');
  // 取「某个选择器后面第一个 { ... }」的规则体，避免整份 CSS 里别处的同名声明干扰断言。
  const ruleBody = (selector) => {
    const at = css.indexOf(selector);
    assert.ok(at >= 0, `缺少选择器 ${selector}`);
    const open = css.indexOf('{', at);
    const close = css.indexOf('}', open);
    return css.slice(open + 1, close);
  };
  const cluster = '[data-phase] header [class$="_titleRow"] [class$="_titleCluster"]';
  const body = ruleBody(`${cluster} {`);
  assert.ok(body.includes('overflow-x: auto !important'), '头部集群必须能横向滚动');
  assert.ok(body.includes('overflow-y: hidden !important'), '只滚动横轴，纵向不能把 chip 裁成半截');
  assert.ok(body.includes('scrollbar-width: thin'), '滚动条要细，36px 的头部容不下常规滚动条');
  // 子元素不再压缩：压缩正是 chip 溢出后互相压盖的成因
  assert.ok(
    ruleBody(`${cluster} > * {`).includes('flex: 0 0 auto !important'),
    '集群子元素必须保持固有宽度',
  );
  // 滚动容器是集群，不是整行：右侧 utilities / corner 必须保持固定可点
  assert.ok(
    !/\[class\$="_titleRow"\]\s*\{[^}]*overflow-x/.test(css),
    '不能让整行滚动，否则右栏入口会被推出视口',
  );
  // 细滚动条样式（webkit 需要显式高度才不是 overlay 隐藏态）
  assert.ok(
    css.includes(`${cluster}::-webkit-scrollbar {`),
    '必须给 webkit 定义细滚动条，否则手机上默认是滑动才出现的 overlay',
  );
});

test('issue #181：排版规则不覆盖输入框几何，控制行换行后不被固定行高裁掉', () => {
  const css = readFileSync(new URL('../client/mobile/mobile.css.ts', import.meta.url), 'utf8');
  const exclude = ':has(p):not([data-input-scroll])';
  assert.equal(css.split(exclude).length - 1, 4, 'padding 与 font-size 两组规则都要排除 [data-input-scroll]');
  assert.ok(
    !/\[class\$="_scroll"\]:has\(p\)\s*[{,p]/.test(css),
    '不能留下未排除输入框的 :has(p) 选择器（会压掉皮肤给发送键预留的 padding-right）',
  );
  assert.match(css, /height: auto !important;\s*min-height: 28px !important;/, '换行必须配自适应高度');
  assert.match(css, /max-height: none !important;\s*overflow: visible !important;/, '第二行控件不能被 28px 行盒裁掉');
});

test('issue #196：抽屉工作区保底高度 + 侧栏列可滚动', () => {
  const css = readFileSync(new URL('../client/mobile/mobile.css.ts', import.meta.url), 'utf8');
  assert.match(css, /min-height: min\(55vh, 420px\) !important/, '矮屏上工作区不能被压成 0 高');
  assert.match(css, /\[data-mobile-nav="frame"\] :has\(> \[class\$="_regionArea"\]\)/, '按直接子级定位列根，不靠子元素序号');
  assert.match(css, /overflow-y: auto !important/, '上下固定区块溢出时仍能滚到工作区');
  assert.match(css, /overscroll-behavior: contain !important/);
});

test('DSH Desktop 槽位 wrapper（display:contents）下列定位仍然生效 —— 真机空白回归', () => {
  const css = readFileSync(new URL('../client/mobile/mobile.css.ts', import.meta.url), 'utf8');
  // 现场（DSH Desktop 0.14.0 + 本插件 1.16.14，iPhone 视口 390×844，经 frp 访问）：
  //   frame 的子节点 = [drawerMask, sidebarCol, <div style="display:contents">,
  //                     bottomRow, overlayLayer, leadingSeat]
  // 那个无类名 wrapper 是 dsh-desktop-client-ui 占用 desktop.mode.content 槽后
  // 套上的 display:contents 容器（只改盒树不改 DOM 树），centerCol 的父节点就是它。
  // 于是 `frame > [class*="_centerCol"]` 一条都匹配不到：centerCol 留在
  // grid-area 1/2、被压进 0px 的第 2 轨（实测 x=390 / w=0），手机上整块会话区
  // 不可见 —— 也就是用户报的「中间空白，只剩左侧」。
  const frameDescendant = (name) => new RegExp(
    `\\[data-mobile-nav="frame"\\]\\s+\\[class\\*="${name}"\\]`,
  );
  for (const cls of ['_centerCol', '_sidebarCol']) {
    assert.match(css, frameDescendant(cls), `${cls} 必须用后代选择器（跨过 display:contents wrapper）`);
    assert.ok(
      !new RegExp(`\\[data-mobile-nav="frame"\\]\\s*>\\s*\\[class\\*="${cls}"\\]`).test(css),
      `${cls} 不能用直接子选择器（Desktop 槽位 wrapper 会让它失配）`,
    );
  }
  // 三条状态规则也要跨过 wrapper：抽屉展开 / 收起兜底 / reduced-motion。
  assert.match(css, /\[data-mobile-nav="frame"\]:not\(\[data-sidebar-collapsed\]\) \[class\*="_sidebarCol"\]/);
  assert.match(css, /\[data-mobile-nav="frame"\]\[data-sidebar-collapsed\] \[class\*="_sidebarCol"\]/);
  assert.match(css, /\[data-mobile-nav="frame"\] \[data-sidebar-mask\]\s*\{\s*display:\s*none/);
  // 打包产物也要带上（否则装出来的还是旧选择器）。
  const bundle = readFileSync(new URL('../client/client.js', import.meta.url), 'utf8');
  assert.ok(
    bundle.includes('frame"] [class*="_centerCol"]') || bundle.includes('frame\\"] [class*=\\"_centerCol\\"]'),
    'client.js 必须是重新构建的产物（含后代选择器）——先跑 node client/build.mjs',
  );
});

test('移动端聊天界面顶部适配：消除空 headerLeading 占位、对齐 leadingSeat 安全区与右边栏按钮', () => {
  const css = readFileSync(new URL('../client/mobile/mobile.css.ts', import.meta.url), 'utf8');
  assert.ok(
    css.includes('[data-phase] header > [data-conversation-header-leading]:empty'),
    '空的 headerLeading 列必须收起，避免撑出 64px 左侧空白',
  );
  assert.ok(
    !css.includes('[data-phase] header > :first-child {'),
    '不能再无条件给 header > :first-child 加 32px 左右内边距（0.2.2 首个子元素是空的 headerLeading）',
  );
  assert.ok(
    css.includes('[data-phase] header > :first-child:not([data-conversation-header-leading])'),
    '旧版宿主无 headerLeading 时保留 :first-child 兜底',
  );
  assert.match(
    css,
    /--dsh-safe-area-top:\s*0px;/,
    '默认顶部安全区基线归零，防止 Android / 微信浏览器误判非零 safe-area-inset-top 导致顶部空白',
  );
  assert.match(
    css,
    /\[data-mobile-nav="frame"\] \[data-shell-leading\],\s*\[data-mobile-nav="frame"\] \[class\*="_leadingSeat"\]\s*\{[^}]*top:\s*calc\(var\(--dsh-safe-area-top[^;]*\+\s*10px\)\s*!important;[^}]*left:\s*12px\s*!important;/,
    '开抽屉按钮座必须跟随 safe-area-top 下移并固定 left:12px（不被刘海遮挡，也不留 darwin 88px 空白）',
  );
  assert.match(
    css,
    /\[data-phase\] header \[class\$="_titleRow"\]\s*\{[^}]*padding-inline-start:\s*36px\s*!important;/,
    '标题行左侧紧贴开抽屉按钮预留 36px 避让，消除多余空隙',
  );
  assert.match(
    css,
    /\[data-phase\] header \[class\$="_headerCorner"\]\s*\{[^}]*margin-right:\s*0\s*!important;/,
    '右边栏入口归零桌面负外边距，防止被推出视口右缘',
  );
  assert.match(
    css,
    /\[data-mobile-nav="frame"\] \[data-plugin-panel\] > header\[data-window-drag\]\s*\{[^}]*padding-top:\s*12px\s*!important;/,
    '全局插件面板在窄屏下不能叠加桌面 56px 顶部标题留白',
  );
});

test('移动端左侧抽屉顶部适配：收紧顶栏、恢复品牌标识、统一安全区底色与模态守卫', () => {
  const css = readFileSync(new URL('../client/mobile/mobile.css.ts', import.meta.url), 'utf8');
  const overlay = readFileSync(new URL('../client/mobile/MobileNavOverlay.tsx', import.meta.url), 'utf8');
  const bundle = readFileSync(new URL('../client/client.js', import.meta.url), 'utf8');

  assert.match(
    css,
    /\[data-mobile-nav="frame"\] \[class\*="_sidebarCol"\]\s*\{[^}]*background:\s*var\(--dsw-specific-sidebar-fill/,
    '抽屉列底色与 SidebarRoot 对齐，消除刘海屏顶部色差空条',
  );
  assert.match(
    css,
    /\[data-mobile-nav="frame"\] \[class\*="_sidebarCol"\] \[class\$="_logoRow"\]\s*\{[^}]*height:\s*40px\s*!important;/,
    '抽屉顶栏收紧到 40px，消除原 60px 顶部空白',
  );
  assert.match(
    css,
    /\[data-mobile-nav="frame"\] \[class\*="_sidebarCol"\] \[data-dsh-sidebar-brand-identity\]\s*\{[^}]*display:\s*inline-flex\s*!important;/,
    'DSH Desktop 下在移动端抽屉顶栏恢复品牌标识，避免左上角完全空白',
  );
  assert.equal(MODAL_DIALOG_SELECTOR, '[aria-modal="true"]:not([data-dsh-sidebar-root])');
  assert.ok(
    overlay.includes('document.querySelector(MODAL_DIALOG_SELECTOR)'),
    '抽屉的外部点击/会话点击/Escape 守卫必须排除抽屉自身的 aria-modal="true"（DSH 0.2.2）',
  );
  assert.ok(
    !overlay.includes("document.querySelector('[aria-modal=\"true\"]')"),
    'MobileNavOverlay 不能再直接用未排除抽屉的 [aria-modal="true"] 守卫',
  );
  assert.ok(
    bundle.includes('data-conversation-header-leading') && bundle.includes('data-dsh-sidebar-brand-identity'),
    'client.js 打包产物需包含最新的顶部与抽屉适配样式',
  );
  assert.ok(
    bundle.includes('MicroMessenger') && bundle.includes('--dsh-safe-area-top'),
    'client.js 打包产物需包含针对 Android / 微信的安全区顶部空白隔离逻辑',
  );
});
