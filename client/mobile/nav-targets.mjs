// 抽屉点击规则的判定常量与纯函数 —— 抽成独立 ESM 模块，好让 node 测试直接
// 引入（client 侧是 esbuild 打进 bundle 的，测试里没有 DOM 可用）。

/**
 * 抽屉本体：AppFrame 里被拉成抽屉的侧边栏列。
 *
 * 按类名后缀定位而不是「第几个子元素」：DSH 0.2.2 在窄屏给 frame 插了一个
 * 遮罩（div[data-sidebar-mask]）当第一个子元素，序号定位会指到遮罩上 ——
 * drawer.contains(target) 对抽屉内容一律为 false，「点抽屉外就关」于是把
 * 抽屉里每一次点击都当成外部点击，刚打开的菜单立刻随抽屉一起消失。
 * 生成的类名形如 pI_x6G_sidebarCol，哈希前缀每次构建都会变，后缀稳定。
 *
 * 且**不能用 `frame > ` 直接子选择器**：DSH Desktop 的 dsh-desktop-client-ui
 * 占着 desktop.mode.content 单槽，把列包进一层 div style="display:contents"
 * （只改盒树不改 DOM 树），sidebarCol 在部分宿主形态下就不是 frame 的直接子节点。
 * 用后代选择器两种形态都能命中。
 *
 * @type {string}
 */
export const DRAWER_SELECTOR = '[data-mobile-nav="frame"] [class*="_sidebarCol"]'

/**
 * 抽屉开关 —— 点它不该被「点抽屉外就关」二次触发。
 *
 * - data-mobile-nav="toggle"：本插件自绘的那颗；
 * - data-sidebar-opener：DSH 0.2.2 起官方在窄屏 frame 的 leading 座自带的
 *   开合按钮（ui-sidebar 的 header leading），它同样调 toggleSidebar()。
 *   不豁免的话一次点击会被宿主和插件各开/关一次，净效果是抽屉不动。
 *
 * @type {string}
 */
export const TOGGLE_SELECTOR = '[data-mobile-nav="toggle"], [data-sidebar-opener]'

/**
 * 命中即视为导航的行：点它们要把屏幕让给刚打开的内容，所以顺带关抽屉。
 *
 * 类名现状（2026-08，侧边栏 qDHVXG_* / YDXeBa_* 这一代）：
 * - `YDXeBa_sessionRow`  会话行 —— 命中 [class*="sessionRow"]
 * - `YDXeBa_projectRow`  工作区行 —— **故意不收**：实测它是折叠/展开开关
 *   （aria-expanded 来回翻，会话列表显隐），不是导航。收进来会让每次展开
 *   工作区都把抽屉关掉（issue #72）。
 * 旧一代侧边栏的 `_searchResultWorkspace_` / `_searchResultRow_` 保留，兼容
 * 尚未升级的宿主。
 *
 * @type {string}
 */
export const NAV_TARGETS = [
  'button[data-dsh-taskboard-entry]',
  'button[data-dsh-ssh-entry]',
  // 抽屉底部的 "文件" 入口打开的是 dsh-web-ui 的 explorer 面板，它的 z-index
  // (55) 低于展开的抽屉 (600)，且在抽屉 DOM 之外：抽屉不关就会盖住面板，点
  // 面板里的行又会被"点抽屉外就关"吃掉。所以按导航处理，一起关掉。
  '[data-mobile-nav="files"]',
  '[class*="sessionRow"]',
  '[class*="newSession"]',
  '[class*="searchResultWorkspace"]',
  '[class*="searchResultRow"]',
].join(', ')

/**
 * 行内操作按钮（会话行的 kebab：重命名 / 删除）——点开的是菜单不是内容，
 * 不能按导航处理，否则抽屉一关，刚弹出的菜单跟着没了。
 * @type {string}
 */
export const NAV_EXCLUDE = '[class*="sessionRow"] button'

/**
 * 浮层（portal 到 body 的下拉菜单 / 弹窗）。
 *
 * 抽屉里的控件（工作区区块的"视图选项"、"添加工作区"，会话行的 kebab…）
 * 弹出的菜单在 DOM 上属于 body，不在抽屉里。"点抽屉外就关"因此会把菜单项
 * 的第一下点击吃掉：抽屉先滑走 → 菜单随侧边栏卸载 → 菜单项的 onClick 永远
 * 不执行。手机上表现就是工作区相关菜单"点了没反应"（issue #72）。
 *
 * 落在浮层内的点击一律豁免，交给浮层自己收尾。
 *
 * @type {string}
 */
export const OVERLAY_SELECTOR = [
  '[role="menu"]',
  '[role="listbox"]',
  '[role="dialog"]',
  '[role="tooltip"]',
  '[data-radix-popper-content-wrapper]',
].join(', ')

/**
 * 「手机访问」全屏配置页（`[data-mobile-nav="phone-access"]`）。
 *
 * 它是页面级视图，portal 到 body —— 既不在抽屉 DOM 里，也不该按抽屉的规则
 * 收尾。抽成常量是因为**三条**守卫都要豁免它，任何一条漏掉都会让用户刚点开
 * 的配置页被抽屉一起带走：
 *   1. Escape：抽屉监听 Esc 收起，会与配置页自己的 Esc 处理抢同一次按键；
 *   2. 点抽屉外就关：配置页铺满视口，它的每一次点击都在抽屉之外；
 *   3. 新出现的 aria-modal 自动收抽屉（issue #99）：配置页本身带
 *      aria-modal="true"，抽屉会在它挂载的瞬间把自己收起来 —— 视觉上就是
 *      「点一下入口，抽屉没了、配置页也没了」。
 *
 * @type {string}
 */
export const PHONE_ACCESS_SELECTOR = '[data-mobile-nav="phone-access"]'

/**
 * 抽屉顶部菜单里「手机访问」的入口按钮。
 *
 * **故意不列进 NAV_TARGETS**：那条路是「捕获期点一下就把抽屉关掉」，而入口
 * 按钮自己住在抽屉里 —— 抽屉一关，侧边栏连同这个按钮一起被 React 卸载，
 * 紧接着到达的 onClick 就落在已脱离事件树的节点上，setOpen(true) 永远不执行。
 * 这正是 MobileNavOverlay 注释里记着的「捕获期关抽屉抢在 React 处理 click
 * 之前」那类事故。
 *
 * 改为由按钮自己的 onClick 收尾：先 setOpen(true) 打开配置页（portal 到 body，
 * 与抽屉无关），再调 toggleSidebar() 收起抽屉让出屏幕。顺序由 React 事件保证。
 *
 * @type {string}
 */
export const PHONE_ACCESS_ENTRY_SELECTOR = '[data-mobile-nav="phone-access-entry"]'

/**
 * 真正的模态对话框（设置 / 导出 / PIN 等），显式排除 DSH 0.2.2 抽屉侧边栏自身。
 *
 * 0.2.2 起窄屏展开抽屉时，宿主会给 `[data-dsh-sidebar-root]` 挂 `role="dialog"`
 * 和 `aria-modal="true"`。若直接查 `[aria-modal="true"]`，抽屉打开瞬间就会把自己
 * 误判成模态弹窗，导致「点抽屉外关闭」和「点会话行自动关抽屉」全部失效。
 *
 * @type {string}
 */
export const MODAL_DIALOG_SELECTOR = '[aria-modal="true"]:not([data-dsh-sidebar-root])'

/**
 * 抽屉内一次点击是否算导航（应关抽屉）。命中 NAV_EXCLUDE 的行内按钮不算。
 * @param {Element | null | undefined} target - 点击目标。
 * @returns {Element | null} 命中的导航行，未命中返回 null。
 */
export function navTargetFor(target) {
  if (target == null || typeof target.closest !== 'function') return null
  if (target.closest(NAV_EXCLUDE) !== null) return null
  return target.closest(NAV_TARGETS)
}

/**
 * 一次点击是否落在浮层内（浮层自己会关闭，不该由抽屉规则接管）。
 * @param {Element | null | undefined} target - 点击目标。
 * @returns {boolean}
 */
export function isOverlayTap(target) {
  if (target == null || typeof target.closest !== 'function') return false
  return target.closest(OVERLAY_SELECTOR) !== null
}
