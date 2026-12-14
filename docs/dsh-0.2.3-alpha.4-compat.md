# dsh-pocket × DSH 0.2.3-alpha.4 客户端兼容性审查报告

> ## ✅ 修复落地状态（lead 复核后补记）
>
> 本报告的 **4 条 P0 全部已修复并验证**，`npm test` **241/241 全绿**：
>
> | 报告结论 | 修复 | 回归测试 |
> |---|---|---|
> | §4.2 `body >` 直接子选择器被 `[data-document-portal]` 打断 | `mobile.css.ts` 补 wrapper 内层分支（新旧并存） | 「wrapper 内层也要抬到抽屉之上」 |
> | §4.3 抽屉观察器把插件自己的对话框带走 | `MobileNavOverlay.tsx` 三条守卫接入 `pageViewOwnsScreen()` 豁免 | 「手机访问配置页…」 |
> | §6 设置面板位置链失效（且反向误伤导出框） | 改用 `[data-shortcut-modal="settings"]` 稳定锚点 | 「设置面板不得再用 … 位置链」 |
> | §5 自绘对话框困在抽屉层叠上下文内 | 配置页 `createPortal(node, document.body)` | 同上 |
>
> **审查之外由 lead 追加发现并修复的 1 个缺陷**（真机 Chromium 实测定位）：
> 全屏配置页带 `role="dialog" aria-modal="true"`（无障碍语义，不应为绕开样式而摘除），
> 因而被 §6.5 那条「导出小卡片不得溢出视口」的 `max-width: calc(100vw - 32px)` 命中，
> **铺满视口的全屏页被压成 `100vw-32`**（真机读数 `w=468` / 视口 500，左右各露 16px 底层界面）。
> 修复：给该规则补 `:not([data-mobile-nav="phone-access"])`；修复后真机读数 `w=500`、`cover=100%`。
>
> **另一条 lead 独立实证的结论（比本报告 §6.3 更强）**：旧判定链不只是「漏判」，
> 还会**误伤导出对话框** —— 导出框 `content > :last-child` 是含关闭按钮的 `header`，
> 于是整段移动端 sheet 样式被糊到导出卡片上。两个方向都错，故必须换锚点而非微调链。
>
> **真机验证方式**：解包 0.2.3-alpha.4 的真实 `MOBILE_CSS` + 复刻真实 DOM（含
> `[data-document-portal]` wrapper、`_topStrip`、官方设置面板、导出对话框），
> 在 Chromium 158 下逐条断言；另用真实代理 + 复刻上游 `authorizeIndex` 语义跑通
> 「补 launch token → 303 → 种 cookie → 进入真实应用」。

- **审查对象**：`dsh-pocket-nas` v1.16.17（本仓库 `client/**`）
- **目标宿主**：DSH Desktop **0.2.3-alpha.4**
  （`/Applications/DSH Desktop.app/Contents/Resources/app.asar` →
  `/tmp/asarx/extracted/node_modules/@deepseek-ai/dsh/package.json` = `0.2.3-alpha.4`）
- **性质**：**只读审查**。本报告是唯一写入产物；`client/**`、`lib/**`、`test/**` 均未改动。
- **证据来源**：解包后的 DSH 真实源码/产物（`src/` 与 `lib/`），以及本仓库源码行号。
- **基线测试**：`npm test` → **229 pass / 8 fail**，8 个失败全部在
  `test/launch-token.test.js`（属 **task-4** 的并行在改范围，与本次客户端审查无关）。

> ### ⚠️ 关于证据可信度的一个重要前提（必读）
> 解包目录里同时存在 `src/` 和 `lib/`。**`src/` 不是 `lib/` 的忠实镜像** ——
> 例：`data-dsh-sidebar-root` 在 `dsh-client-ui-sidebar/lib/client.js` 中出现 **1** 次，
> 而在同包 `src/client/SidebarRoot.tsx` 中出现 **0** 次。
> 因此本报告**凡涉及运行时 DOM 契约的结论，一律以 `lib/`（编译产物）为准**，
> `src/` 仅用于阅读可读性更好的实现逻辑，并在两者冲突时明确标注。

---

## 0. 结论速览

| # | 变更 | 影响面 | 结论 |
|---|---|---|---|
| 1 | `react-19-client-runtime` | 全 `client/**` | **已确认不命中**（无任何 React 19 已移除 API） |
| 1b | 同上 · `IconRefreshOutline16` 具名导入 | `client/index.jsx:12,615` | **已确认命中（但已被运行时守卫兜住）** —— 图标恒定回退为 `↻` 文本 |
| 2 | `list-item-roots` | CSS / DOM 查询 | **已确认不命中**（插件 CSS 完全没有 `[data-slot] >` 选择器） |
| 2b | 同上 · `sidebar.footer.action` 行根 | 视觉/布局 | **已确认命中（但无破坏性）** —— 详见 §2.2 |
| 3 | `hoc-slot-children-outlet` | CSS / DOM 查询 | **已确认不命中**（无 `>`/`+`/`~` 跨 hoc 层选择器） |
| 4 | **自绘对话框 z-index 10000 vs 抽屉/模态层** | `client/index.jsx:1003-1047` | **已确认命中（严重）** —— 见 §4，这是「弹窗挤在左侧栏」的**主因之一** |
| 5 | `PocketSettingsTab` 内部 `position:fixed` 弹框 | `client/index.jsx:860,895,907` | **已确认部分命中** —— 见 §5 |
| 6 | **设置面板选择器链失效** | `client/mobile/mobile.css.ts:781-885` | **已确认命中（严重）** —— 见 §6，这是「弹窗挤在左侧栏」的**另一主因** |

**给 lead 的派单优先级**：§4 与 §6 是用户所报「弹窗挤在左侧栏」的两条独立真实路径，
都已被证据坐实，建议优先修。

---

## 1. `react-19-client-runtime` —— 已确认不命中（除 1 处已被守卫的死代码）

### 1.1 DSH 原文

`/tmp/asarx/extracted/node_modules/@deepseek-ai/dsh/docs/upgrade-guide/v0.2.3-alpha.2/react-19-client-runtime/guide.zh.md`：

> 在 0.2.3-alpha.2 中，Web 与 Desktop 外壳向浏览器模块表提供 React 18.3……现在它们提供
> React 19.3，并按 `@types/react` 19.3 编译。DSH 不再支持 React 18。
>
> 插件中最常见的是 `ReactDOM.render`、`findDOMNode`、`unmountComponentAtNode`、
> `react-dom/test-utils`、字符串 ref、旧版 context，以及函数组件上的 `defaultProps`
> 或 `propTypes`。ref 是普通 prop，应读取 `element.props.ref`；读取 `element.ref` 会输出警告。

### 1.2 逐项扫描结果（本仓库 `client/**`，排除构建产物 `client/client.js`）

| 已移除 API | 命中数 | 结论 |
|---|---|---|
| `ReactDOM` / `ReactDOM.render` | 0 | 不命中 |
| `findDOMNode` | 0 | 不命中 |
| `unmountComponentAtNode` | 0 | 不命中 |
| `react-dom/test-utils` | 0 | 不命中 |
| `defaultProps` / `propTypes` | 0 | 不命中 |
| `createClass` | 0 | 不命中 |
| `componentWillMount` / `componentWillReceiveProps` / `componentWillUpdate` | 0 | 不命中 |
| 字符串 ref（`ref="..."` / `ref='...'`） | 0 | 不命中 |
| 旧版 context（`contextTypes` / `childContextTypes` / `getChildContext`） | 0 | 不命中 |

**`useRef` 调用点**（React 19 要求传参，否则 TS 报错；运行时不崩）：

- `client/index.jsx:231` — `const toastTimerRef = useRef(null);` ✅ 已传参
- `client/index.jsx:262` — `const copiedTimerRef = useRef(null);` ✅ 已传参

`client/mobile/*.tsx` 中无 `useRef` 调用。

**结论：本插件在 React 19 运行时下无「已移除 API」类硬故障。** 这是一个明确的好消息，
说明 task-1/task-2 的改动**不需要**为 React 19 做额外迁移。

### 1.3 ⚠️ 一处需要澄清的事实：外壳到底提供 React 18 还是 19？

解包目录里 `node_modules/react/package.json` 与 `react-dom/package.json` 的版本都是
**`18.3.1`**，与升级指南「提供 React 19.3」的表述表面冲突。

**这不是矛盾**，原因：那份 `node_modules/react` 是 **Host 侧（Node/Electron 主进程）**
的依赖树，而指南描述的是 **浏览器模块表**（shared module table）向客户端插件提供的版本。
二者是不同的解析面。

**不确定需人工验证（置信度：中）**：我没有在解包产物中定位到浏览器模块表里 React 19
的实物副本（`grep -rl '"version": "19.'` 在 `node_modules/react{,-dom}/package.json` 上无命中），
因此**无法用静态证据 100% 证明外壳注入的是 19.3**。建议做一次真机验证：

```js
// 在手机端浏览器控制台（或桌面 DevTools）执行：
// 插件的 client bundle 里 React 是从模块表 require 进来的，
// 因此可通过任意一个已挂载组件实例的 owner 链，或直接看模块表缓存来确认。
console.log(Object.keys(window.__ModuleLoader__ ?? {}));
```

**但对本次审查结论无影响**：因为 §1.2 显示插件根本没用任何「18→19 会炸」的 API，
无论外壳给 18 还是 19，这段代码都安全。

### 1.4 `h(Tooltip, ...)` / `h(IconRefreshOutline16, ...)` 在 React 19 下的安全性

#### `h(Tooltip, { label, delayMs: 500 }, railButton)` — `client/index.jsx:1001`

**已确认安全。** 证据：`dsh-client-ui-primitives/src/client/Tooltip.tsx:83` 的签名：

```tsx
export function Tooltip({ label, shortcutKeys, side = 'right', align = 'center', delayMs = 0,
  focusDelayMs = 0, gap = 8, disabled = false, portal = false, maxWidth, openOnClick = false,
  onlyWhenClipped = false, children }: { ...; children: ReactElement<AnchorProps> }) {
```

- 它是**函数组件**，`delayMs` 是显式 props，`label`/`children` 均受支持 → 调用方式正确。
- 内部 `Tooltip.tsx:88` 用 `anchorRef(children)`、`:238` 用 `cloneElement(children, {...})`
  转发 ref 与事件 —— 走的是 **React 19 允许的 element-props 路径**，不是 `findDOMNode`。
- 插件侧 `client/index.jsx:972` 的 `Tooltip == null` 守卫也正确（React 19 下 `undefined`
  组件会抛 error #130，用 `== null` 同时兜住 `undefined` 和 `null`）。

#### `h(IconRefreshOutline16, { size: 14 })` — `client/index.jsx:615`

**已确认命中，但已被守卫兜住，表现为功能降级而非崩溃。**

证据链：

1. `client/index.jsx:12`：
   ```js
   import { Tooltip, IconRefreshOutline16 } from '@deepseek-ai/dsh-client-ui-primitives';
   ```
2. 该导出在 0.2.3-alpha.4 中**不存在**。`dsh-client-ui-primitives/src/client/icons/index.tsx`
   里刷新图标的真实导出是：
   ```tsx
   export const IconRefreshOutlineRegular = productIcon('refresh-outline', 'regular')
   export const IconRefreshOutlineMedium  = productIcon('refresh-outline', 'medium')
   ```
   全文件 **`export const Icon*16` 命中数 = 0**（`grep -c "16"` 亦为 0）。
   即：**primitives 从不导出带 `16` 后缀的图标**。
3. 因此 `IconRefreshOutline16 === undefined`。
4. `client/index.jsx:615` 的守卫生效：
   ```js
   typeof IconRefreshOutline16 === 'function' ? h(IconRefreshOutline16, { size: 14 }) : '↻'
   ```
   → 恒定渲染文本 `↻`。

**实际影响**：设置页「版本信息」行的刷新按钮**永远显示文本 `↻` 而非官方图标**。
不崩溃、可点击、功能完整 —— 属于**外观降级**，不是故障。

**与 `test/mobile-icons.test.js` 的自洽性核对**：

- 该测试的静态断言（`test/mobile-icons.test.js:29-52`）扫描范围是
  `client/mobile/` 下的 `.tsx`/`.ts`，并排除 `icons.ts`。
- **`client/index.jsx` 不在扫描范围内**，因此这条「死导入」不会被现有测试拦住。
- **结论：测试与实现是自洽的（不是矛盾），但存在覆盖盲区** ——
  同一类问题（`*16` 具名导入）在 `index.jsx` 中未被守护。
  建议（供 lead 派单，属可选加固）：把扫描范围扩到 `client/index.jsx`，
  或改用 `client/mobile/icons.ts` 的 `pick()` 解析器统一取图标。

> 注：`client/mobile/icons.ts` 的解析器本身写法**正确且面向未来**：
> 用 `import * as primitives` + `pick()` 而非具名导入，规避了「具名导入不存在的导出
> → undefined → React #130 → 整个 slot 崩溃」的链式故障（该故障的真实历史见
> `test/mobile-icons.test.js:1-13` 的注释）。

---

## 2. `list-item-roots` —— 已确认不命中（CSS 层），一处无破坏性的结构变化

### 2.1 DSH 原文

`.../upgrade-guide/v0.2.3-alpha.2/list-item-roots/guide.zh.md`：

> 在 0.2.3-alpha.2 中，Web Client 的 `list` slot 将每个胜出组件的输出直接放在
> `[data-slot]` 出口内。升级后，每个胜出组件都有一个 `[data-slot-item]` 行根，
> 即使用 `only` 只选一个 `id` 也一样。
>
> 例如把 `[data-slot="conversation.session.header.actions"] > button` 改为
> `[data-slot="conversation.session.header.actions"] > [data-slot-item] > button`。
> ……也要检查 `:last-child` 规则：最后一个行根可能为空。

### 2.2 实现层确认（以 `lib/` 编译产物为准）

`dsh-client-ui-renderer/lib/client.js`（编译产物，真实运行代码）：

```js
Anchor,{"data-plugin":item.entry.module??``,"data-slot-item":``,style:ANCHOR_STYLE,children:guarded(item.entry)}
```

且 `ANCHOR_STYLE` 的定义被确认为：

```js
const ANCHOR_STYLE={display:`contents`}
```

`display: contents` → 行根**不产生布局盒**，但仍参与选择器匹配。与文档一致。

**插件相关的 3 个 slot 全部是 `list` 类型**（逐个核实）：

| slot | 声明位置 | kind |
|---|---|---|
| `sidebar.footer.action` | `dsh-client-ui-sidebar/src/client/contract/slots.ts:89` | `{ kind: 'list'; scope: 'root' }` |
| `conversation.session.header.actions` | `dsh-client-ui-conversation/src/client/apply.ts:459` | `{ kind: 'list', scope: 'session' }` |
| `shell.overlay` | `dsh-client-ui-layout/src/client/index.ts:107` | `{ kind: 'list'; scope: 'root' }` |

→ **三个 slot 现在都会多出 `[data-slot-item]` 行根。**

### 2.3 对插件 CSS 的实际影响：不命中

**决定性证据**：`client/mobile/mobile.css.ts` 中 **完全没有任何 `[data-slot=...]` 选择器**。

```
$ grep -n 'data-slot' client/mobile/mobile.css.ts
716:     is position:relative; the data-slot wrappers are display:contents).   ← 仅注释
```

即：**没有一条规则依赖「slot 出口的直接子元素」**，因此
`list-item-roots` 破坏的正是「`[data-slot="X"] > button`」这一模式，而本插件未使用该模式。

`client/index.jsx` 里的 `POCKET_UI_CSS`（`:80-132`）同样只用自有钩子
（`[data-dsh-pocket-entry]`、`button[data-dshp]`、`[data-dsh-pocket-overlay]` …），
不触碰 slot 出口结构。

**结论：`list-item-roots` 对本插件的 CSS 无破坏性影响 —— 已确认不命中。**

### 2.4 一处结构变化，但无破坏性（供知悉）

`client/mobile/MobileDrawerFooter.tsx` 与 `client/index.jsx` 的 `PocketEntryButton`
现在都被包在各自的 `[data-slot-item]` 行根内（`display: contents`）。

- 由于 `display: contents`，**布局、间距、flex 参与方式都不变**；
- 但需注意：`client/mobile/mobile.css.ts:1129` 的
  `[data-mobile-nav="drawer-actions"] > button { flex: 1 1 0 !important; }`
  依赖的是 `MobileDrawerFooter` **组件自己渲染的** wrapper（`data-mobile-nav="drawer-actions"`），
  该 wrapper 在行根**内部**，属组件自有 DOM，**不受行根影响** → 仍然命中。
  ✅ 已确认安全。

**唯一值得记一笔的风险**：`list-item-roots` 文档明确提到
「**最后一个行根可能为空**」（胜出组件返回 `null` 时留空行根）。
本插件的 `PocketEntryButton` 在 `narrow` 时 `return null`（`client/index.jsx:964`）：

```js
if (narrow) return null; // 仅桌面端显示入口
```

→ **在窄屏下会留下一个空的 `[data-slot-item]` 行根**。
由于该行根是 `display: contents` 且无子元素，**不产生任何可见或可点击区域**，
且插件 CSS 未对行根使用 `:last-child`/`:empty` 规则 → **无实际影响，已确认安全**。
（但这是 task-1 把入口迁到抽屉顶部时需要留意的既有事实。）

---

## 3. `hoc-slot-children-outlet` —— 已确认不命中

### 3.1 DSH 原文

`.../upgrade-guide/v0.2.3-alpha.2/hoc-slot-children-outlet/guide.zh.md`：

> 升级后，渲染器会在该处用一个 `[data-slot-children="key"]` 元素包住内层内容。
> 该元素使用 `display: contents`……但仍参与 DOM 查询与 CSS 选择器的匹配。
>
> 检查插件的样式表、DOM 查询与测试，找出跨越 hoc 层的直接子元素（`>`）、
> 兄弟元素（`+`、`~`）选择器及 `firstElementChild` 等遍历操作。

### 3.2 实现层确认

`dsh-client-ui-renderer/lib/client.js`（编译产物）中 `data-slot-children` 出现 **2** 次，
分别对应两条路径：

```js
// 路径 A：hoc 层之间转发 children
return index===0?body:jsx(Anchor,{"data-plugin":entry.module??``,"data-slot-children":slotKey,style:ANCHOR_STYLE,children:body})

// 路径 B：owner 传入的 children（无适用层时直接渲染，不产生出口）
children: outer===void 0 ? opts?.children : jsx(Anchor,{"data-plugin":moduleName,"data-slot-children":slotKey,style:ANCHOR_STYLE,children:opts?.children})
```

与文档一致（含「没有适用层时，它仍原样渲染 owner 的内容，没有 `children` 出口」）。

### 3.3 对插件的实际影响：不命中

本插件**不注册任何 hoc 层**（`ctx.slots.register` 全部注册在 `list` slot 上，
见 `client/mobile/mobile-apply.tsx:444,454,468` 与 `client/index.jsx:1089`）。

逐项核查文档要求的检查面：

| 检查项 | 结果 |
|---|---|
| 跨 hoc 层的 `>` 直接子元素选择器 | **0 处**（插件无 `[data-slot] >` 选择器，见 §2.3） |
| 跨 hoc 层的 `+` / `~` 兄弟选择器 | **0 处** |
| `firstElementChild` 遍历 | **0 处**（`grep -n "firstElementChild" client/mobile/*.ts client/mobile/*.tsx client/*.jsx` 无命中） |
| `closest('[data-slot]')` 查询 | **0 处** |

**结论：`hoc-slot-children-outlet` 对本插件无影响 —— 已确认不命中。**

### 3.4 附带核实：`client/mobile/mobile.css.ts` 的 24 处 `:first-child`

文档提示要检查 `:first-child`。逐条核对后结论：**全部安全**，因为它们作用的父元素
都是**组件自有 DOM 或官方非 slot 容器**，而非 slot 出口：

- 主体是 §6 的设置面板规则（`[aria-modal="true"]:has(> :first-child > ...)`）——
  这些父元素是官方 `div.VOzbGW_panel`，不是 slot 出口（但其**判定链已失效**，见 §6）；
- `client/mobile/mobile.css.ts:645` — `[data-phase] header > :first-child:not([data-conversation-header-leading])`
  作用在官方 header 上；
- `client/mobile/mobile.css.ts:564,568,572` — `[data-composer-card="true"] > [class$="_row"] > :first-child`
  作用在官方 composer 卡片上。

**没有一处 `:first-child` 跨 slot 行根。** ✅

---

## 4. ⚠️ 自绘对话框（z-index 10000）vs 抽屉/模态层 —— **已确认命中（严重）**

> 这是任务描述里点名要求给出明确结论的问题。**结论：会被影响，且存在两条独立的真实故障路径。**

### 4.1 插件的对话框实现

`client/index.jsx:1003-1016`（`PocketEntryButton` 内）：

```jsx
open ? h('div', {
  role: 'dialog',
  'aria-modal': 'true',
  'aria-label': t('section'),
  'data-dsh-pocket-dialog': '',
  'data-dsh-pocket-overlay': '',
  style: {
    position: 'fixed', inset: 0, zIndex: 10000,
    background: 'var(--dsw-alias-bg-mask-1, rgba(15,17,21,.55))',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    padding: 20,
  },
  onClick: (e) => { if (e.target === e.currentTarget) setOpen(false); },
},
  h('div', { 'data-dsh-pocket-panel': '', style: { ... maxWidth: 560, maxHeight: 'min(88vh, 820px)' ... } },
    ...
  ),
) : null,
```

**关键事实：该对话框没有 portal。**
`grep -rn "createPortal\|useDocumentPortal" client/index.jsx client/mobile/*.tsx` → **无命中**。

它是 `PocketEntryButton` 的 React 子节点，而 `PocketEntryButton` 注册在
`sidebar.footer.action`（`client/index.jsx:1089-1100`），该 slot 的出口位于
**侧边栏列的 footer 内部**：

```jsx
// dsh-client-ui-sidebar/src/client/SidebarRoot.tsx:441-448
<div className={css.footArea}>
  <div className={css.footerActions}>
    {renderSlot('sidebar.footer.action', { wide })}
  </div>
  <div className={css.settingsArea}>{renderSlot('sidebar.settings', { wide })}</div>
</div>
```

→ **对话框的 DOM 祖先是 `.sidebarCol`。**

### 4.2 路径一：z-index 10000 被「困」在抽屉的层叠上下文内（这是关键）

很多人会以为「10000 > 1200，所以肯定盖住抽屉」。**这是错的**，因为
**z-index 只在同一个层叠上下文（stacking context）内比较。**

逐条证据（`dsh-client-ui-layout/src/client/AppFrame.module.css`）：

```css
/* :1-8 —— .frame 自身不创建层叠上下文 */
.frame {
  position: relative;   /* ← 仅 relative */
  display: grid;
  ...
  /* 注意：没有 z-index 声明 → z-index: auto → 不创建层叠上下文 */
}

/* :320-330 —— 抽屉模式下的侧边栏列 */
.frame[data-sidebar-drawer] .sidebarCol {
  position: absolute;
  grid-area: auto;
  inset: 0 auto 0 0;
  z-index: 71;          /* ← 定位元素 + z-index ≠ auto ⇒ 创建层叠上下文 */
  ...
}

/* :397-402 —— 官方 overlay 层 */
.overlayLayer { position: absolute; inset: 0; z-index: 20; pointer-events: none; }
```

且 `AppFrame.tsx:331` 确认 `.sidebarCol` 是 `.frame` 的**直接子元素**：

```jsx
<div className={css.sidebarCol} ...>
```

**推理链**：

1. `.frame` 是 `position: relative` 但 **`z-index: auto`** → **不创建**层叠上下文。
2. `.sidebarCol` 是 `position: absolute` + **`z-index: 71`** → **创建**层叠上下文。
3. 插件的对话框是 `.sidebarCol` 的 DOM 后代 → **它的 `z-index: 10000` 只在
   `.sidebarCol` 这个上下文内部有效**。
4. 对外部世界而言，整个抽屉（连同里面的 10000 对话框）**统一以 `z-index: 71` 参与比较**。
5. 因此：**任何位于 `.sidebarCol` 之外、z-index > 71 的元素，都会盖住这个 10000 的对话框。**

**具体后果**：

| 外部元素 | z-index | 结果 |
|---|---|---|
| 插件自己的移动端 backdrop（`mobile.css.ts:144-152`） | 30 | 对话框在其上 ✅ |
| `.drawerMask`（`AppFrame.module.css:344-353`） | 70 | 对话框在其上 ✅ |
| `.overlayLayer`（官方 overlay 层） | 20 | 对话框在其上 ✅ |
| **第三方侧边栏插件面板**（注释称 `@linxin666/dsh-web-ui-all` 侧栏 1100） | 1100 | **盖住对话框** ❌ |
| **body 级模态层**（插件自己抬到 `mobile.css.ts:338-341` 的 1210） | 1210 | **盖住对话框** ❌ |
| 插件的 body 级 portal 提升（`mobile.css.ts:321-327`，menu/tooltip/alert → 1220） | 1220 | **盖住对话框** ❌ |
| 视口级 banner/toast（`mobile.css.ts:270-275` 注释提到 9999） | 9999 | **盖住对话框** ❌ |

**这正是用户所报「弹窗挤在左侧栏」的机制之一**：在窄屏（抽屉展开）时，
抽屉以 71 参与层叠，而插件自己把 body 级弹层抬到了 1210/1220 ——
**插件亲手把自己的对话框埋在了自己的弹层规则之下**。

> 注：`mobile.css.ts:338-341` 那条把 `body > [role="presentation"]:has([aria-modal="true"])`
> 与 `body > [role="dialog"][aria-modal="true"]` 抬到 1210 的规则，**只对 body 直接子元素生效**。
> 插件自己的对话框不是 body 直接子元素（它嵌在 `.sidebarCol` 里），
> 所以**这条救命规则对它完全无效**。这是一个非常容易被误判为「已处理」的盲点。

### 4.3 路径二：抽屉的「模态弹窗自动收抽屉」观察器会把它带走（**确定性 bug**）

`client/mobile/MobileNavOverlay.tsx:283-301`：

```jsx
useEffect(() => {
  if (!mobile || !open) return
  const observer = new MutationObserver((mutations) => {
    for (const m of mutations) {
      let hit = false
      m.addedNodes.forEach((node) => {
        if (!(node instanceof Element)) return
        if (node.matches('[aria-modal="true"]') && !node.hasAttribute('data-dsh-sidebar-root')) hit = true
        else if (node.querySelector(MODAL_DIALOG_SELECTOR) !== null) hit = true
      })
      if (hit) { toggleSidebar(); break }
    }
  })
  observer.observe(document.documentElement, { childList: true, subtree: true })
  return () => observer.disconnect()
}, [mobile, open, toggleSidebar])
```

其中（`client/mobile/nav-targets.mjs:96`）：

```js
export const MODAL_DIALOG_SELECTOR = '[aria-modal="true"]:not([data-dsh-sidebar-root])'
```

**匹配性核对**（逐条对照 `client/index.jsx` 的四个自绘弹框）：

| 弹框 | 位置 | `role="dialog"` | `aria-modal="true"` | 是否被观察器命中 |
|---|---|---|---|---|
| 主配置对话框 | `index.jsx:1003-1008` | ✅ | ✅ | **是** ❌ |
| 免责声明弹框 | `index.jsx:860` | ✅ | ✅ | **是** ❌ |
| 局域网开关确认弹框 | `index.jsx:895` | ❌ 无 | ❌ 无 | 否 ✅ |
| 恢复出厂确认弹框 | `index.jsx:907` | ❌ 无 | ❌ 无 | 否 ✅ |

**后果（确定性）**：在**移动端抽屉展开**时点击「手机访问」入口 →

1. 对话框挂载，带 `aria-modal="true"`；
2. 上述 observer 立即收到 mutation，`hit = true`；
3. **调用 `toggleSidebar()` 收起抽屉**；
4. 而对话框的 DOM 祖先正是被收起的 `.sidebarCol`；
5. `.sidebarCol` 收起时被施以 `transform: translateX(-100vw)`
   （`client/mobile/mobile.css.ts:292`）且 `visibility: hidden`
   （`mobile.css.ts:371-373`）；
6. → **对话框跟着抽屉一起滑出视口 / 被隐藏**。

**这就是「弹窗挤在左侧栏那边」最直接的解释**：用户看到的不是「挤在左边」，
而是对话框被钉在（或随）抽屉列内 —— 一个 `position: fixed` 元素若其祖先有
`transform`，其包含块会从视口退化为该祖先。注意 `mobile.css.ts:352-354`：

```css
[data-mobile-nav="frame"]:not([data-sidebar-collapsed]) [class*="_sidebarCol"] {
  transform: none !important;   /* 展开态刻意用 none 而非 translateX(0) */
}
```

该规则**只在展开态**把 transform 归零（注释 `mobile.css.ts:343-351` 解释了原因：
identity transform 仍会创建包含块）。**一旦 observer 把抽屉收起，这条规则不再匹配，
`transform: translateX(-100vw)` 重新生效 → 对话框的包含块变成抽屉 →
`position: fixed; inset: 0` 的对话框退化为「相对抽屉定位」，
视觉上正是**挤在左侧栏**。

**这是一条完整的、可复现的因果链，与用户描述高度吻合。**

### 4.4 结论与修复方向（供 lead 派单）

**明确结论：`client/index.jsx` 的自绘对话框在移动端会被抽屉/模态层影响，
存在两条独立故障路径，其中路径二（§4.3）是确定性的、必然触发的。**

推荐修复（二选一，或组合）：

1. **【推荐】把对话框 portal 到 `document.body`**（任务描述本身也推荐此方向）。
   这样它会成为 body 直接子元素，从而：
   - 脱离 `.sidebarCol` 的层叠上下文（解决 §4.2）；
   - 命中 `mobile.css.ts:338-341` 的 `body > [role="dialog"][aria-modal="true"]`
     抬升规则（自动获得 1210）；
   - 脱离 `.sidebarCol` 的 transform 包含块（解决 §4.3 的视觉症状）。
   实现上可直接用 `react-dom` 的 `createPortal`（需把 `react-dom` 加入
   `client/build.mjs:20` 的 `external` 列表，并从模块表 require）。

2. **让观察器豁免本插件自己的对话框**：给 `MODAL_DIALOG_SELECTOR` 或
   `MobileNavOverlay.tsx:290` 的判断加一条排除，例如
   `:not([data-dsh-pocket-dialog])`（插件已在该元素上打好 `data-dsh-pocket-dialog` 标记，
   见 `index.jsx:1007`）。这只解决 §4.3，**不解决 §4.2 的层叠问题**，
   故建议与方案 1 配合，而不是单独使用。

**顺带一提（task-2 的范围）**：`mobile.css.ts:338-341` 与 `:781` 这些规则都是
「按结构猜测官方模态层」。0.2.3-alpha.4 的官方设置面板是
`div.VOzbGW_overlay[role="presentation"]`（`dsh-client-ui-settings-general/lib/client.js`
中 `SettingsRoot_module_css_default.overlay`，`z-index: 1000`），
**由 `SettingsPanel` 内部直接渲染**（见 §6.2 的 `useDocumentPortal` 讨论），
其 `role="presentation"` ✅ 与选择器一致。这部分**未发现失效**。

---

## 5. `PocketSettingsTab` 内部 `position: fixed` 弹框在窄屏下的表现

`PocketSettingsTab`（`client/index.jsx:169-930`）内部有三个 `position: fixed` 弹框：

| # | 弹框 | 行号 | `role`/`aria-modal` | z-index |
|---|---|---|---|---|
| A | 安全免责声明 | `index.jsx:860-879` | `role="dialog"` + `aria-modal` | 10000 |
| B | 局域网开关确认 | `index.jsx:895-904` | 无 | 10000 |
| C | 恢复出厂确认 | `index.jsx:907-916` | 无 | 10000 |
| D | Toast | `index.jsx:926-928` | 无（`role` 缺省） | 10001 |

### 5.1 结论：已确认部分命中

**A（免责声明）和 B/C（两个确认框）都嵌在 `PocketSettingsTab` 的返回树里**，
而 `PocketSettingsTab` 渲染在对话框面板内部（`client/index.jsx:1044`：

```jsx
h('div', { style: { padding: 18, overflowY: 'auto' } },
  h(PocketSettingsTab, { rpcCall, t }),
),
```

→ **它们是 §4 那个对话框的子孙**，因此**同样继承 §4 的全部问题**：

1. 同样被困在 `.sidebarCol` 的层叠上下文（10000 对外仍是 71）；
2. 抽屉收起时，它们的包含块退化为被 transform 的 `.sidebarCol`。

**额外风险（A 专属）**：弹框 A 带 `aria-modal="true"`（`index.jsx:860`）→
**它自己也会触发 §4.3 的观察器**，在它打开时把抽屉收走，
导致「点『开启公网』→ 免责声明弹框一出现，整个对话框连同弹框一起滑出屏幕」。
这是比主对话框更容易复现的路径（触发链更短）。

**B/C 相对安全的一点**：它们没有 `aria-modal` 属性，**不会**触发观察器；
但仍受 §4.2 的层叠上下文约束。

### 5.2 另一个独立问题：B/C 缺少模态语义

弹框 B（`index.jsx:895`）与 C（`index.jsx:907`）**既无 `role="dialog"` 也无
`aria-modal="true"`**。这带来两个后果：

1. **无障碍缺陷**：屏幕阅读器不会把它们识别为模态对话框。
2. **行为不一致**：`MobileNavOverlay` 的「Esc 关闭抽屉」与「点抽屉外关闭」守卫
   （`MobileNavOverlay.tsx:96` 与 `:258`，均以 `MODAL_DIALOG_SELECTOR` 为条件）
   **对它们不生效** —— 用户按 Esc 或点击弹框遮罩时，
   抽屉的关闭逻辑会抢先执行，把整个对话框一起带走。

> 这一点是**推断**（基于对两处守卫代码的静态阅读），
> **置信度：中高**。建议在真机上按「移动端打开配置页 → 点『关闭』局域网站 → 弹框 C 出现 →
> 按 Esc / 点弹框外」验证一次。

### 5.3 窄屏适配：Toast（D）

`index.jsx:927` 的 Toast 用 `left:50%; top:50%; transform: translate(-50%,-50%)` +
`maxWidth: 280`。**在 390px 视口下宽度充裕，无溢出风险** ✅。

### 5.4 设置页卡片本身在窄屏的表现

`styles.card`（`client/index.jsx:65`）为 `maxWidth: 480`。
在 390px 视口下会被对话框面板的 `padding: 20`（`index.jsx:1013`）与内层 `padding: 18`
（`index.jsx:1043`）共同挤压 —— 可用宽度约 `390 - 40 - 36 = 314px`。
`maxWidth` 是上限而非固定宽，**会正常收缩，不溢出** ✅。
但**间距偏紧**，若 task-1 要把配置页改为移动端全屏，建议一并放宽内边距。

---

## 6. ⚠️ 设置面板选择器链在 0.2.3-alpha.4 下失效 —— **已确认命中（严重）**

> 这是任务描述第 2 条要求重点核实的「判定链是否还成立」。
> **结论：不成立。`client/mobile/mobile.css.ts:781-885` 的全部移动端设置面板规则已失效。**
> （这也与 **task-2** 的假设一致，此处提供独立证据。）

### 6.1 插件依赖的判定链

`client/mobile/mobile.css.ts:781`：

```css
[aria-modal="true"]:has(> :first-child > :last-child > button):not(:has([role="navigation"])) {
```

即插件假设：**设置面板的直接子元素里，第一个孩子的最后一个孩子是一个 `<button>`**
（注释 `mobile.css.ts:775-780` 说明：它想借此识别「设置导航 tab 列表里的 `<button>` tab」）。

### 6.2 0.2.3-alpha.4 的真实面板结构（决定性证据）

`dsh-client-ui-settings-general/lib/client.js` 中 `SettingsPanel` 的编译产物：

```js
jsxs(`div`,{className:SettingsRoot_module_css_default.overlay,role:`presentation`,children:[
  jsx(`div`,{className:...mask,"aria-hidden":`true`,onClick:onClose}),
  jsxs(`div`,{ref:panel,tabIndex:-1,"data-shortcut-modal":`settings`,
             className:...panel,role:`dialog`,"aria-modal":`true`,"aria-labelledby":titleId,children:[
    jsx(`div`,{className:...navTitle,id:titleId,tabIndex:-1,"data-modal-autofocus":...,
               children:renderSlot(`settings.header`,{})}),                    // ← 子元素 1
    jsxs(`nav`,{className:...nav,children:[                                     // ← 子元素 2
      jsx(`div`,{className:...navList,children: rows.map(row=>
        jsxs(`button`,{type:`button`,ref:...,className:clsx(...navCell, ...),...}))}),
      jsx(`div`,{"data-dsh-settings-sidebar-footer":true,children:renderSlot(`settings.sidebar.footer`,{})})
    ]}),
    jsxs(`div`,{className:...header,children:[                                  // ← 子元素 3
      jsx(`div`,{className:...actions,children:renderSlot(`settings.action`,{})}),
      jsxs(`button`,{type:`button`,ref:closeButtonRef,className:...close,...})
    ]}),
    jsx(`div`,{className:...options,children: ...renderFactorySlot(`settings.section.view`,...)})
                                                                               // ← 子元素 4
  ]})
]})
```

**面板的直接子元素顺序被确认为**：

```
1. div.VOzbGW_navTitle   ← 即 :first-child
2. nav.VOzbGW_nav        （内含 navList > button.navCell …）
3. div.VOzbGW_header     （内含 actions + button.close）
4. div.VOzbGW_options    ← 即 :last-child
```

### 6.3 判定链为何失效

插件测试的是 `:first-child > :last-child > button`，代入真实结构：

```
:first-child           = div.VOzbGW_navTitle
:first-child > :last-child = navTitle 的最后一个孩子
                             = renderSlot('settings.header', {}) 的内容
:last-child > button   = 该内容里有没有 <button>？
```

- 插件**没有注册任何 `settings.header` 贡献**
  （`grep -rn "settings.header" client/` → 无命中；插件已在 `index.jsx:1088` 注明
  「不再注册 settings.section」）。
- 因此 `navTitle` 为空或仅含一个空 wrapper → **其内不可能有 `<button>`**。
- → **判定链不成立，`mobile.css.ts:781` 起的所有规则全部不匹配。**

**第二个门 `:not(:has([role="navigation"]))` 也不起作用**：
真实 `nav` 元素是 `<nav className="VOzbGW_nav">`，
**没有 `role="navigation"` 属性**（`grep -c 'role:\`navigation\`'` 在
`dsh-client-ui-settings-general/lib/client.js` 中 = **0**）。
该门本意是排除别的面板，此处既不误伤也不生效 —— 属于无害但无效的死条件。

### 6.4 失效后果（与用户症状对应）

面板的官方桌面样式（同一 `lib/client.js` 内的 CSS）：

```css
.VOzbGW_overlay{ z-index:1000; justify-content:center; align-items:center; display:flex; position:fixed; inset:0 }
.VOzbGW_panel{
  z-index:1; width:824px;
  height:min(800px, calc(100vh - 2 * max(24px, var(--dsh-frame-overlay-top,24px))));
  ...
  grid-template:"VOzbGW_title VOzbGW_header""VOzbGW_nav VOzbGW_options" minmax(0,1fr) / 212px minmax(0,1fr);
  display:grid; position:relative; overflow:hidden
}
```

即：**824px 宽 + 212px 两栏网格**，桌面布局。

插件的移动端规则（`mobile.css.ts:781-800`）本应把它改成
`left:8px; width: calc(100vw - 16px); flex-direction: column`。
**这些规则全部失效后**，面板在 390px 视口下会：

- 被官方 `max-width: calc(100vw - 48px)` 压到 **342px**；
- 但**仍是 `display: grid` 两栏**（`212px + minmax(0,1fr)`）→
  右栏只剩 `342 - 212 = 130px`；
- `mobile.css.ts:814` 那条「非设置面板的模态框限制到 `100vw-32`」也会
  因判定链失效而**不再豁免**设置面板（选择器方向相反，实际影响较小）。

**→ 视觉表现正是「挤在左侧栏那边」**：212px 的导航栏占据面板左侧 62% 的宽度，
内容被压成一条 130px 的窄条。**这与用户描述高度吻合。**

### 6.5 修复方向（供 lead 派单给 task-2）

**改用稳定锚点，不要再依赖子元素序号。** 0.2.3-alpha.4 已提供两个可靠钩子：

1. **`data-shortcut-modal="settings"`** —— 由官方显式写入
   （`SettingsPanel` 的 `"data-shortcut-modal":\`settings\``），
   **语义明确、不随 DOM 顺序变化**，是最佳锚点。
2. `[role="dialog"][aria-modal="true"]` 配合 `:has(nav)` —— 次选，
   因为 `nav` 是语义元素且结构稳定。

建议把 `mobile.css.ts:781` 及其后所有派生规则
（`:803`、`:807`、`:814`、`:820`、`:827`、`:830`、`:842`、`:848`、`:852`、`:879`、`:883`、
`:1050`、`:1266`）里的判定链统一替换为：

```css
[aria-modal="true"][data-shortcut-modal="settings"]
```

> **重要提示**：`mobile.css.ts:814` 的
> `[aria-modal="true"]:not([data-dsh-sidebar-root]):not(:has(> :first-child > :last-child > button))`
> 也用了同一条失效链。改成 `[data-shortcut-modal="settings"]` 后，
> 这条「导出对话框限宽」规则需要相应改为
> `[aria-modal="true"]:not([data-shortcut-modal="settings"])` 才保持原意。

---

## 7. 已确认安全的部分（避免重复劳动）

以下各项**均已核实无需改动**：

1. **React 19 已移除 API** —— 全 `client/**` 零命中（§1.2）。
2. **`useRef` 调用** —— 2 处均已传参（`index.jsx:231,262`）。
3. **`h(Tooltip, ...)`** —— 调用方式与 `Tooltip.tsx:83` 签名一致，React 19 安全（§1.4）。
4. **`client/mobile/icons.ts` 的 `pick()` 解析器** —— 用命名空间访问规避具名导入陷阱，
   写法正确且面向未来（§1.4）。
5. **`list-item-roots` 对 CSS 无影响** —— 插件无任何 `[data-slot] >` 选择器（§2.3）。
6. **`client/mobile/mobile.css.ts:1129` 的 drawer-actions flex 规则** ——
   作用于组件自有 wrapper，不受行根影响（§2.4）。
7. **`hoc-slot-children-outlet` 无影响** —— 无 hoc 层、无跨层选择器、无 `firstElementChild`（§3.3）。
8. **24 处 `:first-child`** —— 无一处跨 slot 行根（§3.4）。
9. **`mobile.css.ts:338-341` 的 body 级模态层抬升规则** ——
   对官方设置面板（`role="presentation"` + 内部 `aria-modal`）**仍然命中**（§4.4）。
10. **Toast 窄屏宽度** —— 280px < 390px，无溢出（§5.3）。
11. **`styles.card` 的 `maxWidth: 480`** —— 是上限值，窄屏正常收缩不溢出（§5.4）。
12. **`MODAL_DIALOG_SELECTOR` 对 `data-dsh-sidebar-root` 的排除** ——
    该属性在 **0.2.3-alpha.4 的编译产物中确实存在**
    （`dsh-client-ui-sidebar/lib/client.js`：`"data-dsh-sidebar-root":""`），
    排除逻辑有效，抽屉不会把自己误判成模态框（§0 的证据前提）。
13. **`[data-dsh-sidebar-toggle]` / `[data-sidebar-opener]` / `[data-conversation-header-corner]` 等钩子** ——
    在 `SidebarRoot.tsx:266,290-294` 与 `AppFrame.tsx:315,329,345,349` 中均可对应到真实属性。

---

## 8. 需要修改的具体位置清单（供 lead 派单）

| 优先级 | 文件:行号 | 问题 | 建议 | 归属 |
|---|---|---|---|---|
| **P0** | `client/mobile/mobile.css.ts:781`（及派生 `:803,807,814,820,827,830,842,848,852,879,883,1050,1266`） | 设置面板判定链 `:has(> :first-child > :last-child > button)` 在 0.2.3-alpha.4 下失效 → 面板退回 824px 两栏布局 → **「挤在左侧栏」** | 改用 `[aria-modal="true"][data-shortcut-modal="settings"]`；同步修正 `:814` 的反向条件 | **task-2** |
| **P0** | `client/index.jsx:1003-1047` | 自绘对话框未 portal，DOM 祖先为 `.sidebarCol`（`z-index:71`）→ 10000 被困在抽屉层叠上下文内；且抽屉收起时包含块退化 → **「挤在左侧栏」** | portal 到 `document.body`；需把 `react-dom` 加入 `client/build.mjs:20` 的 `external` | **task-1** |
| **P0** | `client/mobile/MobileNavOverlay.tsx:290` | 观察器把带 `aria-modal="true"` 的新增节点一律视为「外部模态」→ 收起抽屉 → 把插件自己的对话框一起带走 | 加排除 `:not([data-dsh-pocket-dialog])`（标记已在 `index.jsx:1007` 打好） | **task-1** |
| **P1** | `client/index.jsx:860`（免责声明弹框） | 带 `aria-modal="true"` → 同样触发上述观察器，触发链更短、更易复现 | 随 P0 一并修复 | **task-1** |
| **P1** | `client/index.jsx:895,907` | 局域网开关 / 恢复出厂确认框缺 `role="dialog"` + `aria-modal` → 无障碍缺陷，且不触发模态守卫（Esc / 点外会连对话框一起关） | 补上 `role="dialog"` + `aria-modal="true"`；**但需先修 P0**，否则补上后会立即触发观察器 | **task-1** |
| **P2** | `client/index.jsx:12,615` | `IconRefreshOutline16` 在 0.2.3-alpha.4 不存在（primitives 只导出 `IconRefreshOutlineRegular/Medium`）→ 刷新按钮恒定显示文本 `↻` | 改用 `IconRefreshOutlineRegular`，或复用 `client/mobile/icons.ts` 的 `pick()` | **task-1**（可选） |
| **P2** | `test/mobile-icons.test.js:29-52` | 静态扫描范围只覆盖 `client/mobile/`，漏掉 `client/index.jsx` 的同类死导入 | 扩大扫描范围到 `client/index.jsx` | **需新建任务**（属 `test/`，本任务只读） |

---

## 9. 不确定 / 需人工验证项

以下各项**我没有足够证据下定论**，请勿当作已确认结论使用：

1. **外壳实际注入的 React 版本**（§1.3）。
   解包目录中 `node_modules/react` 为 `18.3.1`，与升级指南「提供 React 19.3」表面冲突；
   我未能定位浏览器模块表中 React 19 的实物副本。
   *影响评估：对本插件无实际影响*（因为零命中已移除 API），但若后续引入新代码需留意。
   **验证方式**：在 Web GUI 的 DevTools 中检查模块表提供的 React 版本。

2. **§5.2 关于 B/C 弹框「不触发模态守卫」的推断**。
   基于静态阅读 `MobileNavOverlay.tsx:96` 与 `:258` 得出，**置信度中高**，未做真机复现。
   **验证方式**：移动端打开配置页 → 触发弹框 C → 按 Esc / 点弹框外，观察是否连对话框一起关闭。

3. **§4.2 中「第三方侧边栏插件面板 z-index 1100 盖住对话框」**。
   该数值来自 `mobile.css.ts:270-275` 的**注释**（转述 `@linxin666/dsh-web-ui-all` 的行为），
   我**未在本机验证该第三方插件是否安装、其真实 z-index 是多少**。
   *但 §4.2 的核心结论（10000 被困在 71 内）不依赖此数值* ——
   只要存在任何 z-index > 71 的 `.sidebarCol` 外部元素即可成立，
   而插件自己的 `mobile.css.ts:338-341`（1210）与 `:321-327`（1220）已经满足该条件。

4. **§6.4 的「130px 窄条」是几何推算，非实测截图**。
   推算依据为官方 `width:824px` + `max-width:calc(100vw - 48px)` + `212px` 首列，
   在 390px 视口下得出。**建议真机截图确认**（预期：导航栏约占面板左侧 62%）。

5. **`src/` 与 `lib/` 不一致的完整范围未知**（§0 前提）。
   我已确认 `data-dsh-sidebar-root` 这一个具体差异，但**未系统 diff 全部包**。
   若后续审查需要引用 `src/` 中的 DOM 结构，**必须先用 `lib/` 复核**。

---

## 10. 复现与验证命令

供后续任务直接复用（均为只读）：

```bash
# 确认宿主版本
grep -m1 '"version"' /tmp/asarx/extracted/node_modules/@deepseek-ai/dsh/package.json

# 确认 3 条变更的 DSH 原文
B=/tmp/asarx/extracted/node_modules/@deepseek-ai/dsh/docs/upgrade-guide/v0.2.3-alpha.2
cat $B/react-19-client-runtime/guide.zh.md
cat $B/list-item-roots/guide.zh.md
cat $B/hoc-slot-children-outlet/guide.zh.md

# 确认 list 行根与 hoc children 出口在编译产物中真实存在
grep -o 'data-slot-item'   /tmp/asarx/extracted/node_modules/@deepseek-ai/dsh-client-ui-renderer/lib/client.js | wc -l   # → 1
grep -o 'data-slot-children' /tmp/asarx/extracted/node_modules/@deepseek-ai/dsh-client-ui-renderer/lib/client.js | wc -l # → 2

# 确认三个 slot 都是 list 类型
grep -n "sidebar.footer.action" /tmp/asarx/extracted/node_modules/@deepseek-ai/dsh-client-ui-sidebar/src/client/contract/slots.ts
grep -n "conversation.session.header.actions" /tmp/asarx/extracted/node_modules/@deepseek-ai/dsh-client-ui-conversation/src/client/apply.ts
grep -n "'shell.overlay'" /tmp/asarx/extracted/node_modules/@deepseek-ai/dsh-client-ui-layout/src/client/index.ts

# 确认设置面板真实结构（§6 的决定性证据）
node -e "const s=require('fs').readFileSync('/tmp/asarx/extracted/node_modules/@deepseek-ai/dsh-client-ui-settings-general/lib/client.js','utf8');const i=s.indexOf('SettingsPanel');console.log(s.slice(i,i+2200))"

# 确认抽屉层叠上下文（§4 的决定性证据）
grep -n -A12 'data-sidebar-drawer\] \.sidebarCol' /tmp/asarx/extracted/node_modules/@deepseek-ai/dsh-client-ui-layout/src/client/AppFrame.module.css
grep -n -A6 '^\.frame {' /tmp/asarx/extracted/node_modules/@deepseek-ai/dsh-client-ui-layout/src/client/AppFrame.module.css

# 确认插件侧无 slot 直接子元素选择器
grep -n 'data-slot' client/mobile/mobile.css.ts     # → 仅 1 行注释
grep -n 'firstElementChild' client/mobile/* client/index.jsx   # → 无命中

# 基线测试
npm test    # → 229 pass / 8 fail（8 个均为 test/launch-token.test.js，属 task-4）
```

---

*报告生成：compat-audit（task-3）。本任务为只读审查，未修改 `client/**`、`lib/**`、`test/**`。*
