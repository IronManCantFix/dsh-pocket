/**
 * Mobile stylesheet for the DSH web shell.
 *
 * Hooks are the stable framework attributes only — no hashed classes:
 * - `[data-mobile-nav="frame"]`     our marker on the AppFrame element (value-scoped so
 *                                   it never matches the plugin's own controls)
 * - `[data-sidebar-collapsed]`     AppFrame: sidebar is in the compact rail state
 * - `[data-side="sidebar"|"details"]` AppFrame drag handles
 * - `[data-shell-overlay]`         AppFrame overlay layer (used to locate the frame)
 * - `[data-phase]`                 conversation root phase (hero|active|settling)
 *
 * Below the official auto-collapse breakpoint (1024px) the rail is removed
 * from the grid entirely; the sidebar column becomes an overlay drawer that
 * slides in when the frame leaves the collapsed state (narrowExpanded).
 */
export const MOBILE_CSS = `
/* ---------- base control styles (rendered at any width, hidden where unused) ---------- */

[data-mobile-nav="toggle"],
[data-mobile-nav="files"] {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  flex: none;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: var(--dsw-alias-label-secondary, inherit);
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
[data-mobile-nav="toggle"]:hover,
[data-mobile-nav="files"]:hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(0, 0, 0, .06));
}
[data-mobile-nav="toggle"]:focus-visible,
[data-mobile-nav="files"]:focus-visible {
  outline: 2px solid var(--dsw-alias-state-business-primary, #4f6ef7);
  outline-offset: 1px;
}
/* Expand the touch target to ~44px without changing the visual size:
   a transparent ::before grows the hit area (layout principle: touch
   targets ≥44px even when the visible control is smaller). */
[data-mobile-nav="toggle"],
[data-mobile-nav="files"] {
  position: relative;
}
[data-mobile-nav="toggle"]::before,
[data-mobile-nav="files"]::before {
  content: '';
  position: absolute;
  inset: -8px;
  border-radius: 50%;
}

/* Drawer footer actions: the relocated Session log download plus the Files
   action that opens the dsh-web-ui explorer sheet. */
[data-mobile-nav="drawer-actions"] {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
/* 宿主没有 aionui explorer 列（官方 DSH 无 dsh-web-ui，issue #48）时隐藏
   移动端「文件浏览」入口（header 图标 + drawer footer 项）——不然点了没反应。 */
[data-mobile-nav-explorer="0"] [data-mobile-nav="files"],
[data-mobile-nav-explorer="0"] [data-mobile-nav="explorer"] {
  display: none !important;
}
[data-mobile-nav="session-log"],
[data-mobile-nav="explorer"] {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 44px;
  padding: 0 14px;
  border: 1px solid var(--dsw-alias-border-l1, rgba(0, 0, 0, .12));
  border-radius: 12px;
  background: transparent;
  color: var(--dsw-alias-label-primary, inherit);
  font-family: inherit;
  font-size: 13px;
  line-height: 20px;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
[data-mobile-nav="session-log"]:hover:not(:disabled),
[data-mobile-nav="explorer"]:hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(0, 0, 0, .06));
}
[data-mobile-nav="session-log"]:disabled {
  color: var(--dsw-alias-label-dimmed, rgba(0, 0, 0, .35));
  cursor: default;
}

/* Floating fallback button (hero / blank phases without a session header).
   Bottom-right: the thumb zone on portrait phones; the 96px bottom offset
   keeps it above the composer card (plus the home-indicator safe area). */
[data-mobile-nav="fab"] {
  position: absolute;
  top: auto;
  right: 12px;
  bottom: calc(env(safe-area-inset-bottom, 0px) + 96px);
  left: auto;
  z-index: 21;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  padding: 0;
  border: 1px solid var(--dsw-alias-border-l1, rgba(0, 0, 0, .12));
  border-radius: 50%;
  background: var(--dsw-alias-button-floating-fill, #ffffff);
  color: var(--dsw-alias-label-primary, inherit);
  cursor: pointer;
  box-shadow: 0 2px 12px rgba(0, 0, 0, .18);
  -webkit-tap-highlight-color: transparent;
}
/* Grow the touch target to ~54px without changing the visual size (same
   transparent ::before trick as the header toggles): the thumb can miss a
   bare 38px circle. */
[data-mobile-nav="fab"]::before {
  content: '';
  position: absolute;
  inset: -8px;
  border-radius: 50%;
}
[data-mobile-nav="fab"]:hover {
  background: var(--dsw-alias-button-floating-hover, rgba(0, 0, 0, .08));
}
[data-mobile-nav="fab"]:focus-visible {
  outline: 2px solid var(--dsw-alias-state-business-primary, #4f6ef7);
  outline-offset: 2px;
}

/* Dimmed backdrop under the open drawer; above every column, below the drawer.
   pointer-events: none —— 点击穿透（issue #38）：backdrop 只负责视觉压暗，
   不抢点击。关闭抽屉改由 MobileNavOverlay 的 document 级「抽屉外点击」监听处理
   （等价于原来的点击遮罩关闭，且抽屉内点击不再被 backdrop 吃掉）。 */
[data-mobile-nav="backdrop"] {
  position: absolute;
  inset: 0;
  z-index: 30;
  background: rgba(0, 0, 0, .45);
  pointer-events: none;
  animation: dsh-mobile-nav-fade .2s var(--ds-ease-in-out, ease-in-out);
  -webkit-tap-highlight-color: transparent;
}
@keyframes dsh-mobile-nav-fade {
  from { opacity: 0; }
  to { opacity: 1; }
}
/* Settings sheet entrance: the official dialog mounts with no animation at
   all, so it snaps in. Fade + slight rise/scale reads as a proper sheet. */
@keyframes dsh-mobile-nav-sheet-in {
  from {
    opacity: 0;
    transform: translateY(14px) scale(.98);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
/* Preview sheet rise: the aionui preview column opens as a bottom sheet. */
@keyframes dsh-mobile-nav-sheet-up {
  from {
    opacity: 0;
    transform: translateY(28px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

/* ---------- mobile-only layout ---------- */

@media (max-width: 1023px) {
  /* --- Phone chrome ---
     The system status bar stays visible (no fullscreen). Two adjustments
     make it behave:
     - touch-action: manipulation kills double-tap-to-zoom (and the 300ms
       tap delay) while keeping pan and pinch zoom; the client also
       suppresses legacy-iOS gesturestart as a fallback.
     - With the client's viewport-fit=cover, env(safe-area-inset-top) is the
       status bar / notch height; the rules below push the app content below
       it so the status bar never covers anything. Off notched phones (or in
       a normal browser tab where the layout viewport already sits below the
       status bar) the inset is 0 and nothing shifts. */
  html,
  body {
    touch-action: manipulation !important;
  }

  /* 顶部安全区变量：
     只有真正的 iOS 设备且无宿主原生标题栏（非微信等内嵌 WebView）才启用
     env(safe-area-inset-top)。在 Android（含微信内嵌浏览器）或非全屏 Web 下，
     系统/宿主状态栏已有独立顶栏承接，强制归零，避免 Chromium 误把状态栏高度
     计入 safe-area-inset-top 导致聊天顶部与抽屉顶部多出几十像素的空档。 */
  :root {
    --dsh-safe-area-top: 0px;
  }
  html[data-dsh-safe-top="1"] {
    --dsh-safe-area-top: env(safe-area-inset-top, 0px);
  }
  html[data-dsh-safe-top="0"] {
    --dsh-safe-area-top: 0px !important;
  }

  /* AppFrame: the drawer takes the sidebar column out of grid flow, so the
     remaining in-flow items (center, details) land in tracks 1..2: give the
     center every pixel and keep the details track at zero. The top padding
     clears the status bar / notch for every in-flow surface (session header,
     messages, composer); the absolutely-positioned drawer is unaffected (its
     containing block is the frame's padding box, i.e. still the frame top). */
  [data-mobile-nav="frame"] {
    position: relative !important;
    grid-template-columns: minmax(0, 1fr) 0 0 !important;
    padding-top: var(--dsh-safe-area-top, env(safe-area-inset-top, 0px)) !important;
  }

  /* 主内容列在官方样式里有显式 grid-column: 2——
     网格被压缩成 [1fr, 0, 0] 后它会落在 0px 的第 2 轨，整个主界面被挤出
     视口（只剩背景图）。必须显式把它拉回第 1 轨（issue #5）。
     第 3 列（details）保持 0 轨即可，无需处理。

     DSH 0.2.2 起不能再按「第几个子元素」定位：官方 AppFrame 在窄屏开启
     自带抽屉（.frame[data-sidebar-drawer]）并在 frame 里插入
     div[data-sidebar-mask] 当第一个子元素，于是 > :nth-child(2) 从主内容列
     变成了侧边栏列，主内容列留在 0px 的第 2 轨 —— 会话界面整个消失（只剩
     背景/左侧栏）。改用官方 CSS Module 类名后缀定位（形如 pI_x6G_centerCol，
     哈希前缀每次构建都变，后缀稳定），与元素顺序解耦。

     **必须用后代选择器，不能加 >**（真机实测，DSH Desktop 0.14.0）：Desktop
     的 dsh-desktop-client-ui 占着 desktop.mode.content 单槽，把 AppFrame 的
     主/右两列包进一层 div style="display:contents"；display:contents 只改盒树、
     不改 DOM 树，所以 centerCol 的父节点是那个无类名 wrapper，加 > 的规则一条都
     匹配不到。实测该状态下 centerCol 仍落在 0px 的第 2 轨（x=390、w=0）——手机上
     整块会话区不可见，只剩抽屉/侧栏；改成后代选择器后 x=0、w=390 恢复正常。
     上游 6db75aa 只在 dsh web CLI 上验证（无槽位占用者 → centerCol 是直接子节点），
     所以当时用 > 是够的。 */
  [data-mobile-nav="frame"] [class*="_centerCol"] {
    grid-column: 1 !important;
    grid-row: 1 !important;
    min-width: 0 !important;
  }

  /* The sidebar column (first grid child) becomes a left drawer. The drawer
     hugs the sidebar content exactly (the wide sidebar carries an inline
     width, ~280px): a fixed 92vw box would leave a white strip where the
     container background shows beside the content.
     Closed state: translateX(-110%) — more than -100% of the max-content
     width — guarantees the whole drawer (and its shadow, had it one) leaves
     the viewport. A mere -100% leaves a sliver on screen; -105% (as used
     before) left 14px of the drawer plus a long 32px-blur shadow gradient
     visible along the left edge of the main UI. No box-shadow at all: the
     dimmed backdrop already separates drawer from content.
     Z-index note: the backdrop renders inside the shell's overlay layer
     ([data-shell-overlay]), which forms its own stacking context. Third-party
     plugins can force that layer up with !important (dsh-update-checker sets
     it to 500), and when the layer outranks the drawer, the backdrop paints
     ABOVE the drawer and swallows every tap — the drawer opens but no row
     can be pressed (every tap just closes it). The drawer must therefore
     outrank any such raise.
     1200 (was 600) clears the mobile layers shipped by
     @linxin666/dsh-web-ui-all — its sidebar pane is z-index 1100, its
     details pane 1000 and its full-screen frame ::after mask 1050 (issue
     #67: that mask sat on top of the 600 drawer and ate every tap). Still
     far under the fixed-position banners/toasts (z 9999) that float at the
     viewport level.

     0.2.2 起同样改为按官方类名后缀定位：窄屏自带抽屉时 frame 的第一个子
     元素是 div[data-sidebar-mask]，> :first-child 会把抽屉样式套到遮罩上
     （一块不透明的 92vw 面板），真正的侧边栏列反而留在网格里。 */
  [data-mobile-nav="frame"] [class*="_sidebarCol"] {
    position: absolute !important;
    inset: 0 auto 0 0 !important;
    box-sizing: border-box !important;
    width: max-content !important;
    max-width: 92vw !important;
    z-index: 1200 !important;
    /* 收起态滑出：用**视口宽度**位移，不再用 translateX(-110%)（自身宽度的
       百分比）。百分比位移的基准是抽屉自身宽度，而该宽度由 width:max-content
       决定 —— 装第三方侧边栏插件（如 dsh-better-sidebar）时可能算成折叠 rail
       的宽度（~20–40px），-110% 于是只移出几十像素，左侧残留一条带图标的窄条
       挡住对话。视口宽度与抽屉自身宽度无关，任何结构下都移得干净。 */
    transform: translateX(-100vw);
    transition: transform .28s var(--ds-ease-in-out, ease-in-out);
    /* 与 SidebarRoot 使用同一底色 token（--dsw-specific-sidebar-fill），避免刘海屏
       顶部 safe-area 与抽屉主体出现上白下灰的色差空条，同时兼容 darwin 透明底。 */
    background: var(--dsw-specific-sidebar-fill, var(--dsw-alias-bg-base, #ffffff)) !important;
    /* Keep the drawer's own content below the status bar / notch: the drawer
       spans the full frame height (its absolute containing block is the
       frame's padding box, so the frame's own safe-area padding does NOT
       reach it). The drawer background paints the status-bar strip, which
       the client's theme-color meta matches, so the strip reads seamless. */
    padding-top: var(--dsh-safe-area-top, env(safe-area-inset-top, 0px)) !important;
    padding-bottom: env(safe-area-inset-bottom, 0px) !important;
    /* Kill the official sidebarCol right border: with the backdrop the edge
       reads cleanly, and the settings dialog (width:100% of this box) stays
       pixel-flush with the drawer. */
    border-right: none !important;
  }

  /* Portaled popovers must paint ABOVE the drawer.
     DSH's popover primitives render into <body> on one fixed layer:
       Menu.tsx:683    createPortal(list, document.body)     -> role="menu", z 1100
       Tooltip.tsx:279 createPortal(content, document.body)  -> role="tooltip" [data-portal], z 1100
       Toast.tsx:75    createPortal(<div role="alert">)      -> role="alert", z 1100
     The drawer above is 1200, so every menu opened from a drawer control is
     painted UNDER it: the sidebar 「更多」 menu is fully covered, a session
     row's kebab only shows the sliver past the drawer edge.
     Lift the body-level popover layer above the drawer: 1220 clears every DSH
     portal layer (menu/tooltip/toast 1100) and still sits far below the
     viewport-level banners/toasts (z 9999).

     ⚠️ 0.2.3-alpha.4 起必须同时匹配 wrapper 内层，见下面 useDocumentPortal 的说明：
     body > X 只对旧宿主成立，新宿主里 X 是 [data-document-portal] 的子元素。 */
  body > [role="menu"],
  body > [role="listbox"],
  body > [role="tooltip"],
  body > [data-portal],
  body > [role="alert"],
  body > [data-document-portal] > [role="menu"],
  body > [data-document-portal] > [role="listbox"],
  body > [data-document-portal] > [role="tooltip"],
  body > [data-document-portal] > [data-portal],
  body > [data-document-portal] > [role="alert"] {
    z-index: 1220 !important;
  }

  /* Full-screen modal surfaces outrank the drawer as well.
     SettingsRoot portals its overlay at z 1000, the Modal primitive's root is
     1000 too — both under the 1200 drawer, so opening 设置 while the drawer
     is out leaves the drawer painted over the sheet. Matched by shape rather
     than a CSS-modules hash (those rotate on every build): a body-level
     presentation root holding a modal dialog, plus the dialog roots portaled
     on their own (PlatformOverlay is <div role="dialog" aria-modal="true">
     itself, at z 1001). Popovers opened from inside such a sheet stay one
     step higher (1220) so a dropdown still clears the sheet that owns it.

     ⚠️ 失效根因（0.2.3-alpha.4，已实证）：0.2.3-alpha.4 给所有 document portal
     加了一层 wrapper。dsh-client-ui-renderer/src/client/document-portal.tsx：
       const wrapper = doc.createElement('div')
       wrapper.setAttribute('data-document-portal', '')
       wrapper.style.display = 'contents'
       ...
       if (!layer.isConnected) doc.body.append(layer)
     它的文档注释原文：
       「Its [data-document-portal] wrapper is a direct body child, so
         document-wide rules for body children address the wrapper's children
         instead.」
     也就是说新宿主下真实 DOM 是
       body > div[data-document-portal] > div.xxx_overlay[role="presentation"]
                                       > div.xxx_panel[role="dialog"][aria-modal]
     overlay 不再是 body 的直接子元素，于是 body > [role="presentation"]:has(...)
     在 0.2.3-alpha.4 下命中数为 0（真实 Chromium 158 实测 n=0）。模态层拿不到
     1210，退回官方默认 1000；抽屉列是 1200 → 1000 < 1200，抽屉盖住模态层，
     这就是「点击左侧弹窗挤在左侧栏那边」的直接成因。
     修法：把 wrapper 内层一起列进选择器组。wrapper 是 display:contents，不产生
     盒，层级不受影响；两套选择器并存可同时兼容新旧宿主（旧宿主没有 wrapper）。 */
  body > [role="presentation"]:has([aria-modal="true"]),
  body > [role="dialog"][aria-modal="true"],
  body > [data-document-portal] > [role="presentation"]:has([aria-modal="true"]),
  body > [data-document-portal] > [role="dialog"][aria-modal="true"] {
    z-index: 1210 !important;
  }

  /* Expanded state (frame without data-sidebar-collapsed) slides the drawer in.
     The open state must be transform:none — NOT translateX(0): an identity
     transform still makes the drawer the containing block for fixed-position
     descendants (the settings dialog's .VOzbGW_overlay is portaled into the
     sidebar DOM). With the identity transform the wide settings sheet
     (100vw-16) overflows the 280px drawer, the dialog's focus scrolls the
     overflow:hidden drawer to scrollLeft=102, and every static child (plus the
     fixed overlay) shifts 102px off-screen. With transform:none the overlay is
     viewport-anchored: it dims the full screen and the sheet sits at left:8. */
  [data-mobile-nav="frame"]:not([data-sidebar-collapsed]) [class*="_sidebarCol"] {
    transform: none !important;
  }

  /* DSH 0.2.2 自带的抽屉遮罩不是被动图层：点它会调 toggleSidebar()。本插件
     自己画了 backdrop 并在 JS 里处理「点抽屉外关闭」，两层叠加会导致一次
     点击被宿主和插件各 toggle 一次（关了又开，看起来抽屉卡住）—— 直接摘掉
     宿主的遮罩，只留我们自己的（与下面 dsh-web-ui-all 遮罩的处理一致，
     issue #67）。 */
  [data-mobile-nav="frame"] [data-sidebar-mask] {
    display: none !important;
  }

  /* 兜底：抽屉收起时，若上面的位移因第三方侧边栏结构没能把面板移出视口，
     直接把该列从绘制中摘掉，杜绝任何残留窄条挡住对话。
     用 visibility 而非 display:none —— display:none 会让列脱离网格，第 2/3 列
     的显式 grid-column 可能重新错位（见上面主内容列 issue #5 的教训）；
     visibility 保留布局盒、不绘制、也不接收指针，对网格零影响。
     只在**收起态**生效：展开态由 :not([data-sidebar-collapsed]) 恢复可见。 */
  [data-mobile-nav="frame"][data-sidebar-collapsed] [class*="_sidebarCol"] {
    visibility: hidden !important;
  }

  /* 移动端抽屉顶部适配：
     1) DSH Desktop（dsh-desktop-client-ui）全局把 [data-dsh-sidebar-brand-identity]
        隐藏，导致 60px 高的 _logoRow 左侧整片空白，只剩右上角一颗收起按钮；
        窄屏抽屉内恢复品牌标识，并把 _logoRow / _topStrip 压紧到 40px（与聊天头部
        高度对齐），消除打开抽屉后顶部的大块空档；
     2) 抽屉内收起按钮增大尺寸与 44px 触控热区，单手更好点。 */
  [data-mobile-nav="frame"] [class*="_sidebarCol"] [data-dsh-sidebar-root] {
    padding-top: 4px !important;
    padding-bottom: 8px !important;
  }
  [data-mobile-nav="frame"] [class*="_sidebarCol"] [class$="_logoRow"] {
    height: 40px !important;
    min-height: 40px !important;
    padding: 0 4px 0 8px !important;
    margin-bottom: 6px !important;
  }
  [data-mobile-nav="frame"] [class*="_sidebarCol"] [class$="_topStrip"] {
    height: 40px !important;
    min-height: 40px !important;
    margin: -4px calc(-1 * var(--dsh-sidebar-inline-padding, 8px)) 6px !important;
    padding: 0 12px !important;
  }
  [data-mobile-nav="frame"] [class*="_sidebarCol"] [data-dsh-sidebar-brand-identity] {
    display: inline-flex !important;
  }
  [data-mobile-nav="frame"] [class*="_sidebarCol"] [class$="_brandName"] {
    font-size: 16px !important;
  }
  [data-mobile-nav="frame"] [class*="_sidebarCol"] [data-sidebar-toggle] {
    position: relative !important;
    width: 32px !important;
    height: 32px !important;
  }
  [data-mobile-nav="frame"] [class*="_sidebarCol"] [data-sidebar-toggle]::before {
    content: '';
    position: absolute;
    inset: -6px;
  }

  /* ---------- 抽屉顶部菜单：「手机访问」入口 ----------
     入口由 MobilePhoneAccess 运行时 append 进 _topStrip / _logoRow（这两个横条
     在 DSH 0.2.3-alpha.4 没有对外插槽）。形态刻意与同一行的
     [data-sidebar-toggle] 对齐：36×36 圆形、纯图标、hover 走官方 token ——
     两者并排时读起来是同一组"顶部菜单"，而不是一个外挂控件。

     注意**不要**给容器加 margin-left:auto：_topStrip 是 justify-content:flex-end，
     容器紧跟 toggle 自然就靠右；加了 auto 反而在 _logoRow（左品牌右按钮）里
     把入口推到最左，与 toggle 分居两端。 */
  [data-mobile-nav="menu"] {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    flex: none;
  }
  [data-mobile-nav="phone-access-entry"] {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    flex: none;
    padding: 0;
    border: none;
    border-radius: 50%;
    background: transparent;
    color: var(--dsw-alias-label-secondary, inherit);
    cursor: pointer;
    position: relative;
    -webkit-tap-highlight-color: transparent;
  }
  [data-mobile-nav="phone-access-entry"]:hover {
    background: var(--dsw-alias-interactive-bg-hover, rgba(0, 0, 0, .06));
  }
  [data-mobile-nav="phone-access-entry"]:focus-visible {
    outline: 2px solid var(--dsw-alias-state-business-primary, #4f6ef7);
    outline-offset: 1px;
  }
  /* 视觉 36px、触控热区 44px：透明 ::before 撑开命中区域，不改布局盒。 */
  [data-mobile-nav="phone-access-entry"]::before {
    content: '';
    position: absolute;
    inset: -4px;
    border-radius: 50%;
  }
  /* 窄屏抽屉顶栏已压到 40px（见上面的 _logoRow/_topStrip 收紧规则），36px 的
     按钮再叠 margin 会把横条撑高；这里只保留垂直居中，不再额外留边。 */
  [data-mobile-nav="frame"] [class*="_sidebarCol"] [data-mobile-nav="menu"] {
    margin: 0;
  }

  /* ---------- 「手机访问」全屏配置页 ----------
     它是页面级视图（portal 到 document.body），不是桌面那种居中卡片。层级
     取 1210：与宿主模态层同档、高于抽屉（1200），低于菜单层（1220）——
     配置页里打开的下拉菜单仍然要能盖住它，而它自己必须盖住抽屉。

     用 100dvh 而不是 100vh：手机浏览器地址栏收放会改 vh，dvh 跟着实际可视区
     走，底部的"恢复出厂设置"按钮不会被地址栏切掉。 */
  [data-mobile-nav="phone-access"] {
    position: fixed;
    inset: 0;
    /* 与上面那条通用模态层规则同值（1210），这里显式 !important 是**故意的**：
       配置页是 body 的直接子元素且带 role=dialog/aria-modal，会被通用规则
       body > [role="dialog"][aria-modal="true"] 一并命中。两处必须同值 ——
       任何一边单独调都会让配置页与其它模态互相盖住。 */
    z-index: 1210 !important;
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
    width: 100%;
    height: 100dvh;
    background: var(--dsw-alias-bg-base, #fff);
    color: var(--dsw-alias-label-primary, inherit);
    /* 安全区：顶部让开刘海/状态栏，底部让开手势条。 */
    padding-top: var(--dsh-safe-area-top, env(safe-area-inset-top, 0px));
    padding-bottom: env(safe-area-inset-bottom, 0px);
  }
  /* 顶部标题栏与聊天头部同高（40px + 安全区），左中右三段：返回 / 标题 / 占位。 */
  [data-mobile-nav="phone-access-bar"] {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex: none;
    height: 48px;
    box-sizing: border-box;
    padding: 0 8px;
    border-bottom: 1px solid var(--dsw-alias-border-l2, #e5e7eb);
  }
  [data-mobile-nav="phone-access-bar"] > strong {
    flex: 1;
    min-width: 0;
    text-align: center;
    font-size: 15px;
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  [data-mobile-nav="phone-access-close"] {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    flex: none;
    height: 36px;
    padding: 0 10px 0 6px;
    border: none;
    border-radius: 18px;
    background: transparent;
    color: var(--dsw-alias-state-business-primary, #4f6ef7);
    font: inherit;
    font-size: 15px;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }
  [data-mobile-nav="phone-access-close"]:hover {
    background: var(--dsw-alias-interactive-bg-hover, rgba(0, 0, 0, .06));
  }
  [data-mobile-nav="phone-access-close"]:focus-visible {
    outline: 2px solid var(--dsw-alias-state-business-primary, #4f6ef7);
    outline-offset: 1px;
  }
  /* 与返回键等宽的占位，标题才是真居中而不是被左侧键挤偏。 */
  [data-mobile-nav="phone-access-spacer"] {
    flex: none;
    width: 62px;
  }
  /* 正文：唯一滚动容器。overscroll-behavior:contain 阻止滑到底后把滚动传给
     底层会话列表（移动端串滚是最容易被当成"页面坏了"的细节）。 */
  [data-mobile-nav="phone-access-body"] {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    -webkit-overflow-scrolling: touch;
    padding: 16px 16px 24px;
    box-sizing: border-box;
  }

  /* DSH 0.2.2 的开抽屉按钮座（leadingSeat）是 AppFrame 内的 position:absolute：
     1) 必须叠加 --dsh-safe-area-top，否则刘海屏/PWA 下会陷在状态栏里，与下移后
        的聊天头部错位（头部左侧空出）；
     2) 固定 left:12px，避免 darwin 形态下按桌面交通灯预留 88px 造成左上角大片空白；
     3) 扩大点击热区到 44px。 */
  [data-mobile-nav="frame"] [data-shell-leading],
  [data-mobile-nav="frame"] [class*="_leadingSeat"] {
    top: calc(var(--dsh-safe-area-top, env(safe-area-inset-top, 0px)) + 10px) !important;
    left: 12px !important;
  }
  [data-mobile-nav="frame"] [data-sidebar-opener] {
    position: relative !important;
  }
  [data-mobile-nav="frame"] [data-sidebar-opener]::before {
    content: '';
    position: absolute;
    inset: -8px;
    border-radius: 50%;
  }

  /* DSH Desktop 会在全局插件面板的 header 上叠加 56px 的桌面标题栏留白，
     与 AppFrame [data-global-panel] 的 48px 叠在一起会导致顶部大片空白。 */
  [data-mobile-nav="frame"] [data-plugin-panel] > header[data-window-drag] {
    padding-top: 12px !important;
  }

  /* Drag handles are useless on touch and would float over the drawer. */
  [data-side="sidebar"],
  [data-side="details"] {
    display: none !important;
  }

  /* --- Conversation text on mobile ---
     The official message flow keeps desktop's 32px side gutters and 16px
     type. On a phone: shrink the type a notch and widen the lines by
     trimming the gutters (the sidebar drawer list keeps its size). The
     flow's scroll container is the only _scroll element holding markdown
     <p> paragraphs — the composer's own scroll (textarea) is excluded
     via :has(p). */
  /* The official main scroll body reserves scrollbar-gutter for desktop
     scrollbars (8px), which shoves every column off-center on a phone.
     Classic desktop scrollbars (Edge/Chrome) also occupy ~8-17px in a
     phone-sized viewport, shifting the column further. Mobile scrolling
     is touch/wheel, so remove the scrollbar entirely on phones: the
     column is then exactly centered in every browser. */
  [data-phase] [class$="_scrollBody"] {
    scrollbar-gutter: auto !important;
    scrollbar-width: none !important;
  }
  [data-phase] [class$="_scrollBody"]::-webkit-scrollbar {
    display: none !important;
    width: 0 !important;
    height: 0 !important;
  }
  /* Message action rows (copy / run-time badges) can overflow the right
     edge on narrow screens — keep them inside the message width. */
  [data-phase] [class$="_actions"] {
    overflow: hidden !important;
  }
  [data-phase] [class$="_actions"] [class$="_timeEnd"] {
    flex: 0 1 auto !important;
    min-width: 0 !important;
    overflow: hidden !important;
    text-overflow: ellipsis !important;
    white-space: nowrap !important;
  }

  [data-phase] [class$="_scroll"]:has(p):not([data-input-scroll]) {
    padding-left: 20px !important;
    padding-right: 20px !important;
    font-size: 15px !important;
  }
  /* The official markdown styles set an explicit 16px on paragraphs and
     list items, so the container's inherited 15px is not enough. User
     messages render their text in a div whose class carries _text_
     (16px too) — cover it as well. */
  [data-phase] [class$="_scroll"]:has(p):not([data-input-scroll]) p,
  [data-phase] [class$="_scroll"]:has(p):not([data-input-scroll]) li,
  [data-phase] [class$="_scroll"]:has(p):not([data-input-scroll]) [class*="_text_"] {
    font-size: 15px !important;
  }

  /* --- Composer popups as bottom sheets on mobile ---
     Two composer-anchored popups break on phones (field: bottom + side
     cut, only part of the popup visible):
     1. the model pill menu ([role=menu], max 360px, opens upward from the
        pill inside the composer card);
     2. the "/" command palette (max 320px card with the search box — it
        hosts the /model popupSelect list: search + provider-grouped rows).
     Both are position:absolute INSIDE the conversation scrollBody
     (overflow:hidden) and the shell center column (overflow:hidden), so
     the scroll containers clip them mid-list. Forensics showed neither
     layer creates a containing block (no transform/contain/will-change),
     so on mobile we snap whichever popup is open to a viewport-anchored
     sheet: fixed positioning escapes the scroll clip entirely, width is
     deterministic, safe-area keeps it off the gesture bar. A transient
     picker covering the composer is standard mobile UX; selection or an
     outside tap still dismisses it.（移植上游 7209de8 / issue #88） */
  [data-phase] [class$="_root"]:has(> [aria-haspopup="menu"]) > [role="menu"],
  [data-phase] [class$="_card"]:has(> [class$="_search"]) {
    position: fixed !important;
    left: 12px !important;
    right: 12px !important;
    top: auto !important;
    bottom: calc(env(safe-area-inset-bottom, 0px) + 12px) !important;
    width: auto !important;
    min-width: 0 !important;
    max-width: none !important;
    max-height: min(65vh, 480px) !important;
    max-height: min(65dvh, 480px) !important;
    z-index: 130 !important;
    border-radius: 14px !important;
    box-shadow: 0 -4px 28px rgba(0, 0, 0, .18) !important;
  }

  /* Keep DSH's own process disclosures and their expand/collapse behaviour,
     but remove desktop-sized vertical breathing room between consecutive
     context, Skill, and system-prompt entries.（移植上游 5c56d24） */
  [data-phase] [data-turn-process] {
    height: 28px !important;
    padding-bottom: 4px !important;
    margin-bottom: 4px !important;
  }
  [data-phase] [data-turn-process][data-open] {
    margin-bottom: 4px !important;
  }
  [data-phase] [data-disclosure-row] {
    min-height: 24px !important;
  }
  [data-phase] :is([data-context-injection-body], [data-system-prompt-body]) {
    margin-top: 2px !important;
  }

  /* --- Composer bottom row on mobile ---
     Keep add, permission, model, reasoning and send controls on one line at
     the Honor 50's 360px CSS viewport. DSH's stable data-composer-card hook
     survives the editor's textarea -> contenteditable migration.
     （移植上游 5c56d24：旧锚点 [class*="_card"]:has(textarea) 在编辑器改为
     contenteditable 后已失效，改用稳定钩子。） */
  [data-phase] [data-composer-card="true"] > [class$="_row"] {
    flex-wrap: nowrap !important;
    gap: 6px !important;
    /* issue #181：宿主/皮肤把控制行高度钉在 28px，只让 flex-wrap 换行会把
       第二行内容裁掉（实测 scrollHeight 58 / clientHeight 28）。换行必须配上
       自适应高度，才既保住 #170「模型药丸不被压成 0 宽」，又不吞掉控件。 */
    height: auto !important;
    min-height: 28px !important;
    max-height: none !important;
    overflow: visible !important;
  }
  [data-phase] [data-composer-card="true"] > [class$="_row"] > :first-child {
    gap: 8px !important;
    min-width: 0 !important;
  }
  [data-phase] [data-composer-card="true"] > [class$="_row"] > :first-child > :nth-child(2) {
    flex: 0 1 auto !important;
    min-width: 0 !important;
  }
  [data-phase] [data-composer-card="true"] > [class$="_row"] > :last-child {
    flex: 1 1 0 !important;
    min-width: 0 !important;
    gap: 6px !important;
  }

  /* --- 抽屉里的工作区不能被上下固定区块挤没（issue #196）---
     窄屏抽屉高度固定 100%，上部插件入口区与底部 footer 都是 flex:none，
     中间的 regionArea 是 flex:1; min-height:0，在矮屏（如 iPhone SE）会被压到
     0 高，会话列表完全点不到。给工作区一个保底高度，并让它所在的侧栏列可滚动。
     用 :has(> ...) 定位列根：sidebarCol 与真正的侧栏根之间隔着一层
     display:contents 的插槽包装，用子元素序号会选错。 */
  [data-mobile-nav="frame"] :has(> [class$="_regionArea"]) {
    overflow-x: hidden !important;
    overflow-y: auto !important;
    overscroll-behavior: contain !important;
    scrollbar-width: none !important;
  }
  [data-mobile-nav="frame"] :has(> [class$="_regionArea"])::-webkit-scrollbar {
    display: none !important;
  }
  [data-mobile-nav="frame"] [class$="_regionArea"] {
    min-height: min(55vh, 420px) !important;
  }

  /* --- Bottom safe area (home indicator) ---
     The official layout pads for the status bar on top but not for the
     home indicator at the bottom. When the browser chrome hides (PWA /
     fullscreen) the composer sits under the gesture bar. Keep the composer
     stack clear of it. */
  [data-phase] [class$="_composerStack"] {
    padding-bottom: env(safe-area-inset-bottom, 0px) !important;
  }

  /* --- Long agent output on a phone ---
     Code blocks and tables overflow the 20px message gutters; let them
     scroll horizontally on touch instead of breaking the column. pre is a
     semantic element (not a hashed class), stable across dsh upgrades. */
  [data-phase] pre {
    max-width: 100%;
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
  }
  /* Inline images / file cards must never blow out the column width. */
  [data-phase] img {
    max-width: 100%;
    height: auto;
  }

  /* --- Session header on mobile ---
     Layout goal: [toggle/opener] [session title] [mode badge] [rightbar] in a
     clean, vertically centered row without wasted left gaps or right clipping.
     The optional rightbar entry uses the shell's stable header-corner hook
     （移植上游 d2e0b46：按 body 属性开关控制）。 */
  [data-phase] header {
    position: relative !important;
    min-height: 0 !important;
    padding: 8px 12px !important;
  }
  /* 含视图标签行（对话 / 变更等）或 hero 空白头时底边不额外垫高，让标签激活线贴合底线。 */
  [data-phase] header:has([class$="_tabs"]),
  [data-phase] header[class*="_headerBlank"] {
    padding-bottom: 0 !important;
  }
  /* DSH 0.2.2 的 header 改为 2 列网格，首个子元素是通常为空的
     [data-conversation-header-leading]（第 1 列），真正的标题行在 _titleRow（第 2 列）。
     旧规则直接给 header > :first-child 设 min-height:36px + padding:0 32px，
     会把空的第 1 列撑成 64px 宽的空白块，再叠加 _titleRow 自己的 clearance，
     导致标题左侧留出 100px+ 空白。空的 headerLeading 直接收起；老宿主（无
     headerLeading）仍走 :first-child 兜底。 */
  [data-phase] header > [data-conversation-header-leading]:empty {
    display: none !important;
  }
  [data-phase] header > :first-child:not([data-conversation-header-leading]) {
    min-height: 36px !important;
    padding: 0 32px !important;
  }
  [data-phase] header [class$="_titleRow"] {
    position: relative !important;
    min-height: 32px !important;
    padding-inline-start: 36px !important;
    padding-inline-end: 0 !important;
  }
  /* Desktop 形态下 leadingSeat 同时渲染「开抽屉 + 新会话」两颗 28px 按钮，留足 72px 避让。 */
  [data-mobile-nav="frame"]:has([data-shell-leading] [data-dsh-sidebar-new-session]) [data-phase] header [class$="_titleRow"] {
    padding-inline-start: 72px !important;
  }
  /* 宿主提供 aionui 文件浏览按钮时，右侧预留避让槽位。 */
  [data-mobile-nav="frame"][data-mobile-nav-explorer="1"] [data-phase] header [class$="_titleRow"] {
    padding-inline-end: 36px !important;
  }
  /* 官方 headerCorner 带 margin-right:-16px（配桌面 28px 右内边距）；移动端 header
     右内边距收窄到 12px 后，负外边距会把右边栏按钮推出视口右缘 4px，必须归零。 */
  [data-phase] header [class$="_headerCorner"] {
    margin-left: 6px !important;
    margin-right: 0 !important;
  }
  /* 移动端视图标签行收紧上间距与左缩进，与标题行齐平。 */
  [data-phase] header [class$="_tabs"] {
    margin-top: 6px !important;
    padding-left: 0 !important;
  }
  [data-phase] header [class$="_titleCluster"],
  [data-phase] header [class$="_crumbs"] {
    min-width: 0 !important;
  }
  /* 同时覆盖 button 与 span（当前会话标题在 0.2.2 是 span._crumbCurrent），
     让长标题充分利用收紧后的头部宽度，不再被桌面 220px 上限提前截断。 */
  [data-phase] header [class*="_crumb"] {
    max-width: calc(100vw - 104px) !important;
    padding-left: 0 !important;
    padding-right: 0 !important;
  }
  /* The header's leading cluster must SCROLL on a phone instead of painting over
     its neighbours. DSH's title row is a flex row whose every cluster is
     flex: none (ui-conversation ConversationRoot.module.css: titleRow /
     titleCluster / headerUtilities / headerCorner), and it never clips: when the
     crumbs plus the slot chips do not fit, the overflowing cluster simply draws
     on top of the next one — on a phone 「N 个子智能体」 ends up printed over
     「N 个后台任务运行中」, and the trailing corner control is covered as well.
     Giving the flexible cluster overflow-x: auto clips its own content at its
     own edge and makes the chips reachable by swiping, while the utilities and
     the corner seat stay pinned and always tappable. */
  [data-phase] header [class$="_titleRow"] [class$="_titleCluster"] {
    overflow-x: auto !important;
    overflow-y: hidden !important;
    overscroll-behavior-x: contain;
    scrollbar-width: thin;
  }
  /* Children keep their intrinsic width; shrinking is what produced the pile-up. */
  [data-phase] header [class$="_titleRow"] [class$="_titleCluster"] > * {
    flex: 0 0 auto !important;
  }
  /* 3px thumb: a 36px header has no room for a full-size scrollbar. Styling
     ::-webkit-scrollbar also opts the phone out of overlay scrollbars, so the
     hint that the row scrolls stays visible instead of only appearing mid-swipe. */
  [data-phase] header [class$="_titleRow"] [class$="_titleCluster"]::-webkit-scrollbar {
    height: 3px;
  }
  [data-phase] header [class$="_titleRow"] [class$="_titleCluster"]::-webkit-scrollbar-thumb {
    border-radius: 2px;
    background: var(--dsw-alias-scrollbar-bg-l2, rgba(255, 255, 255, 0.28));
  }
  /* The directory toggle sits at the far left of the header (the header
     is position:relative; the data-slot wrappers are display:contents). */
  [data-mobile-nav="toggle"] {
    position: absolute !important;
    left: 8px !important;
    top: 10px !important;
    z-index: 2 !important;
  }
  /* The Files action sits at the FAR RIGHT of the header so it reads as a
     distinct control from the directory toggle on the left (which opens
     the history sidebar). */
  [data-mobile-nav="files"] {
    position: absolute !important;
    left: auto !important;
    right: 8px !important;
    top: 10px !important;
    z-index: 2 !important;
  }
  /* DSH 0.2.2 的 _titleRow 带 container-type:inline-size 且显式 position:relative，
     自绘 toggle/files 在其内部时以 _titleRow 为参照垂直居中，不受下方 _tabs 影响。 */
  [data-phase] header [class$="_titleRow"] [data-mobile-nav="toggle"] {
    left: 0 !important;
    top: 50% !important;
    transform: translateY(-50%) !important;
  }
  [data-phase] header [class$="_titleRow"] [data-mobile-nav="files"] {
    right: 0 !important;
    top: 50% !important;
    transform: translateY(-50%) !important;
  }
  /* 原生右边栏入口默认可见（移植上游 d2e0b46 / issue #122）：这里原来是
     dsh-web-mobile 的「隐藏会话日志胶囊」规则 header > :first-child > :last-child，
     但新版 DSH 把该 header 角落换成了原生右边栏入口，于是被一并藏掉。改为按
     body 属性开关，偏好紧凑头部的用户在设置页关掉即可。 */
  body[data-dsh-pocket-mobile-rightbar="off"] [data-conversation-header-corner] {
    display: none !important;
  }
  /* 右边栏可见时，把「文件」入口左移让位，两者不重叠。 */
  body:not([data-dsh-pocket-mobile-rightbar="off"]) [data-mobile-nav="files"] {
    right: 44px !important;
  }
  body:not([data-dsh-pocket-mobile-rightbar="off"]) [data-phase] header [class$="_titleRow"] [data-mobile-nav="files"] {
    right: 36px !important;
  }

  /* DSH 0.2.2 在窄屏自带一个开抽屉按钮（frame leading 座里的
     button[data-sidebar-opener]，对应 ui-sidebar HeaderLeadingControls）。
     它固定在左上角、调的也是 toggleSidebar()，和我们自绘的 toggle + 浮动
     fab 完全重叠（三个按钮叠在一处）。让位给宿主：有 opener 时藏掉我们的
     两个入口。用 :has() 兜住旧宿主（pre-0.2.2 没有 opener，仍用我们的）。 */
  [data-mobile-nav="frame"]:has([data-sidebar-opener]) [data-mobile-nav="toggle"],
  [data-mobile-nav="frame"]:has([data-sidebar-opener]) [data-mobile-nav="fab"] {
    display: none !important;
  }

  /* --- Settings dialog on mobile ---
     Desktop: 800px two-column grid (212px nav rail + content). Mobile: a
     near-full-width sheet — nav tabs wrap into rows on top, option rows
     stay horizontal (title+description left, control right).

     ⚠️ 判定锚点在 0.2.3-alpha.4 换过一次（已实证）。旧写法靠位置链识别设置面板：
       [aria-modal="true"]:has(> :first-child > :last-child > button):not(:has([role="navigation"]))
     它的推导前提是「panel 的 :first-child 是导航栏、:last-child 里有 <button> 选项卡」。
     0.2.3-alpha.4 的 SettingsPanel（dsh-client-ui-settings-general/src/client/
     SettingsRoot.tsx:78-111）直接子元素顺序是：
       0 div.navTitle   (settings.header slot，纯文本叶子，没有子元素)
       1 nav.nav        (> div.navList > button.navCell...)
       2 div.header     (> div.actions + button.close)
       3 div.options    (settings.section.view)
     于是 > :first-child = navTitle，> :first-child > :last-child = **null**
     （navTitle 是纯文本叶子）→ > :first-child > :last-child > button 恒为假，
     整段移动端设置面板规则全部落空，面板退回桌面 824px 两栏布局 —— 在 390px
     视口下正是「挤在左侧栏那边」。真实 Chromium 158 实测该链命中数 = 0。

     新锚点用官方**显式属性** data-shortcut-modal="settings"（SettingsRoot.tsx:74
     硬编码，不是 CSS-modules 哈希，跨构建稳定），不再依赖子元素顺序。
     同时它天然排除了导出对话框（同一个 Modal 原语，shortcutModal 为空）——
     旧代码用 :not(:has(> :first-child > :last-child > button)) 做的事，现在由
     锚点本身完成，判定更窄也更准。

     下面凡是原「panel > :first-child」= navTitle、原「panel > :last-child」= options
     的位置链，一律换成 > nav（导航）、> :nth-child(3)（header）、> :last-child
     （options）这些在 0.2.3-alpha.4 下实测成立的直接子关系；CSS 解析器实测全部保留。 */
  [role="dialog"][aria-modal="true"][data-shortcut-modal="settings"] {
    position: absolute !important;
    left: 8px !important;
    /* Fixed top (no translateY): a transform on the panel combined with the
       panel overflowing the max-content drawer shifts the fixed overlay's
       coordinate frame, dragging the whole sidebar content off-screen. The
       safe-area inset keeps the sheet below the status bar / notch. */
    top: calc(var(--dsh-safe-area-top, env(safe-area-inset-top, 0px)) + 12px) !important;
    width: calc(100vw - 16px) !important;
    max-width: calc(100vw - 16px) !important;
    /* Height follows the content (no dead space under a short page); it
       caps at 100dvh-24 (less the safe-area top) and the options area
       scrolls only then. */
    height: auto !important;
    max-height: min(800px, calc(100vh - 24px - var(--dsh-safe-area-top, env(safe-area-inset-top, 0px)))) !important;
    max-height: min(800px, calc(100dvh - 24px - var(--dsh-safe-area-top, env(safe-area-inset-top, 0px)))) !important;
    flex-direction: column !important;
    border-radius: 14px !important;
    animation: dsh-mobile-nav-sheet-in .22s var(--ds-ease-out, ease-in-out);
  }
  /* The settings sheet's dimmed mask fades in with the panel (the mask is
     the first child of the overlay that directly contains the sheet). */
  :has(> [role="dialog"][aria-modal="true"][data-shortcut-modal="settings"]) > :first-child {
    animation: dsh-mobile-nav-fade .18s var(--ds-ease-out, ease-in-out);
  }
  @media (prefers-reduced-motion: reduce) {
    [role="dialog"][aria-modal="true"][data-shortcut-modal="settings"],
    :has(> [role="dialog"][aria-modal="true"][data-shortcut-modal="settings"]) > :first-child {
      animation: none !important;
    }
  }
  /* The export dialog (not the settings sheet or 0.2.2's sidebar drawer) must
     never overflow the viewport: the official centered card can be wider than 390px.
     Kept as a :not() on the stable anchor so it needs no positional chain.

     ⚠️ 必须再排除本插件自己的**页面级**浮层（手机访问配置页）：它同样带
     role="dialog"/aria-modal="true"（那是它的无障碍语义，不该为了绕开这条
     样式而摘掉），会被这条 max-width 命中 → 铺满视口的全屏页被压成
     100vw-32，左右各露出 16px 的底层界面。页面级视图的宽度由它自己的
     规则（width:100%）决定，这里只针对「居中小卡片」这一类。 */
  [aria-modal="true"]:not([data-dsh-sidebar-root]):not([data-shortcut-modal="settings"]):not([data-mobile-nav="phone-access"]) {
    max-width: calc(100vw - 32px) !important;
  }
  /* Nav bar: hide the "Settings" caption (redundant on a full-width sheet)
     and wrap the tab list so every tab is visible — a horizontal scroll cut
     the last tab ("Plugins") off with no affordance to scroll.
     panel > nav 是导航栏本身（0.2.3-alpha.4 实测直接子元素）。 */
  [role="dialog"][aria-modal="true"][data-shortcut-modal="settings"] > nav {
    width: 100% !important;
    flex-direction: row !important;
    align-items: center !important;
    gap: 6px !important;
    padding: 10px 12px 8px !important;
  }
  [role="dialog"][aria-modal="true"][data-shortcut-modal="settings"] > nav > :first-child {
    flex-direction: row !important;
    flex-wrap: wrap !important;
    width: 100% !important;
    gap: 6px !important;
    overflow: visible !important;
  }
  /* Content toolbar (Open configuration file + close): spread to the edges
     instead of clustering right with a dead zone on the left. The toolbar
     children carry official auto-margins that would defeat space-between,
     so neutralize them. The close button gets a round tappable base so it
     reads as its own control, not part of the outline button.
     panel > :nth-child(3) 是 div.header（actions + close）。 */
  [role="dialog"][aria-modal="true"][data-shortcut-modal="settings"] > :nth-child(3) {
    justify-content: space-between !important;
    align-items: center !important;
    padding: 0 12px !important;
    min-height: 40px !important;
  }
  [role="dialog"][aria-modal="true"][data-shortcut-modal="settings"] > :nth-child(3) > * {
    margin-left: 0 !important;
    margin-right: 0 !important;
  }
  [role="dialog"][aria-modal="true"][data-shortcut-modal="settings"] > :nth-child(3) > :last-child {
    width: 32px !important;
    height: 32px !important;
    border-radius: 50% !important;
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    background: var(--dsw-alias-interactive-bg-hover, rgba(0, 0, 0, .06)) !important;
  }
  /* Appearance mode cards: the official cube row renders three tall
     vertical cards (~268px) that eat half the sheet. Turn them into a
     compact horizontal trio (icon + label inline, equal widths).
     Relies on the official cube-row class name of this version. */
  [aria-modal="true"] [class$="_cubeRow"] {
    gap: 6px !important;
  }
  [aria-modal="true"] [class$="_cubeRow"] > * {
    flex: 1 1 0 !important;
    flex-direction: row !important;
    align-items: center !important;
    justify-content: center !important;
    gap: 6px !important;
    padding: 10px 8px !important;
    min-height: 0 !important;
  }
  /* Content: the options scroll area gets bottom breathing room so the last
     row never sits flush against the sheet's rounded corner.
     panel > :last-child 是 div.options（0.2.3-alpha.4 实测）。 */
  [role="dialog"][aria-modal="true"][data-shortcut-modal="settings"] > :last-child {
    flex: 1 1 auto !important;
    min-height: 0 !important;
    padding: 0 12px 24px !important;
  }

  /* ---------- dsh-web-ui family compatibility ----------
     The linxin666 plugin suite extends the shell frame directly:
       - aionui-panel appends two trailing grid columns (explorer / preview)
         plus absolute drag handles to [data-dsh-frame]; its 5-track inline
         grid is already overridden above, but the handles and columns would
         still float over the main UI. On mobile the columns leave the grid
         as floating bottom sheets and keep their own visibility state —
         the suite's collapse chevron / preview tabs still work, so no
         feature is lost. The task-board / ssh plugins inject sidebar
         entries and center-column takeover panels; the entries need
         spacing and the kanban needs scrollable columns. */

  /* Touch devices: the drag handles are useless — the floating expand
     button is the opener. */
  .aionui-explorer-handle,
  .aionui-preview-handle {
    display: none !important;
  }

  /* Shared base: both columns leave the grid as floating panels. The
     explorer is gated shut by default (its own persisted expanded state
     must never cover the mobile UI on load); the header Files action opens
     it via the frame marker below, and the sheet's own collapse chevron
     clears it. Preview stays owned by the suite (hidden while no tab is
     open). The per-column rules below override the geometry. */
  [data-aionui-explorer-col],
  [data-aionui-preview-col] {
    position: fixed !important;
    z-index: 55 !important;
    background: var(--aion-bg-base, #ffffff) !important;
    border-left: none !important;
  }
  /* Explorer (file tree) bottom sheet: bottom edge aligned exactly with
     the composer card's bottom line — the card sits 36px above the
     viewport bottom (8px composer padding + the 28px stats strip below
     the card), so the sheet uses the same 36px bottom offset. */
  [data-aionui-explorer-col] {
    visibility: hidden !important;
    left: 8px !important;
    right: 8px !important;
    top: auto !important;
    bottom: 36px !important;
    width: auto !important;
    height: min(55dvh, 460px) !important;
    max-height: calc(100dvh - 44px) !important;
    border-radius: 14px !important;
    overflow: hidden !important;
    box-shadow: 0 -4px 28px rgba(0, 0, 0, .18) !important;
    animation: dsh-mobile-nav-sheet-up .24s var(--ds-ease-out, ease-in-out) !important;
  }
  /* Preview (file content) bottom sheet. Gated shut by default: the suite
     persists open preview tabs in localStorage and restores them on load,
     which would pop the sheet over the fresh UI. The client only sets the
     frame marker after the user taps a file row in the explorer; the
     suite's own collapse chevron clears it via the visibility watcher. */
  [data-aionui-preview-col] {
    visibility: hidden !important;
    position: fixed !important;
    left: 8px !important;
    right: 8px !important;
    top: auto !important;
    bottom: 40px !important;
    width: auto !important;
    height: min(50dvh, 420px) !important;
    max-height: calc(100dvh - 48px) !important;
    border-radius: 14px !important;
    overflow: hidden !important;
    box-shadow: 0 -4px 28px rgba(0, 0, 0, .18) !important;
    z-index: 56 !important;
    animation: dsh-mobile-nav-sheet-up .24s var(--ds-ease-out, ease-in-out) !important;
  }
  /* User-opened preview sheet (frame marker, set on file-row tap). */
  [data-mobile-nav="frame"][data-aionui-preview-open] [data-aionui-preview-col] {
    visibility: visible !important;
  }
  /* The Files action opens the explorer sheet (frame marker). */
  [data-mobile-nav="frame"][data-aionui-explorer-open] [data-aionui-explorer-col] {
    visibility: visible !important;
  }
  /* The open drawer must never sit under a sheet: while the frame is in the
     narrow-expanded state both sheets yield (later in the file than the
     open marker rule, so it wins at equal specificity). */
  [data-mobile-nav="frame"]:not([data-sidebar-collapsed]) [data-aionui-explorer-col],
  [data-mobile-nav="frame"]:not([data-sidebar-collapsed]) [data-aionui-preview-col] {
    visibility: hidden !important;
  }
  /* The suite's own expand button reads the store state we bypass on
     mobile — hide it; the header Files action is the opener. */
  .aionui-floating-expand {
    display: none !important;
  }

  /* dsh-web-ui sidebar entries (task board / ssh) sit flush against each
     other — give the injected rows breathing room. */
  button[data-dsh-taskboard-entry],
  button[data-dsh-ssh-entry] {
    margin-bottom: 8px !important;
  }

  /* Task board: five kanban columns at minmax(0,1fr) crush into ~78px phone
     strips. Give every column a usable minimum and let the row scroll. */
  [data-dsh-taskboard-board] > [class$="_columns"] {
    grid-template-columns: repeat(5, minmax(240px, 1fr)) !important;
    overflow-x: auto !important;
  }
  /* The floating button must not float over a takeover panel (task board /
     ssh own the center column while active). */
  html[data-dsh-taskboard-active] [data-mobile-nav="fab"],
  html[data-dsh-ssh-active] [data-mobile-nav="fab"],
  html[data-dsh-taskboard-active] [data-mobile-nav="backdrop"],
  html[data-dsh-ssh-active] [data-mobile-nav="backdrop"] {
    display: none !important;
  }
  /* Board header: let the search field take the slack instead of squeezing
     the action buttons. */
  [data-dsh-taskboard-board] > [class$="_boardHeader"] [class$="_search"] {
    flex: 1 1 auto !important;
    min-width: 80px !important;
  }

  /* ---------- dsh-web-ui polish: plugin market search ----------
     The market tab row (Discover / Themes / Installed + the plugin search
     box) is a no-wrap flex: at 390px the tabs plus the ~218px search box
     (~475px total) overflow the ~334px sheet and the search box runs off
     the right edge of the screen (it also forces a horizontal scrollbar on
     the sheet's options area). Let the row wrap: the tabs keep the first
     line and the search box gets its own full-width second line. */

  [aria-modal="true"] [class$="_tabs"] {
    flex-wrap: wrap !important;
    row-gap: 8px !important;
  }
  [aria-modal="true"] [class$="_searchInline"] {
    flex: 1 1 100% !important;
    width: 100% !important;
    max-width: 100% !important;
  }

  /* ---------- dsh-usage-stats polish: usage & balance panel ----------
     The panel's stats row shows three token counters side by side
     (today / month / total). The counters use tabular nowrap figures whose
     min-content width overflows the ~336px panel body on a phone: figures
     clip at the row's edges and the panel grows a horizontal scrollbar.
     Stack the three counters vertically — full-width rows, so the figures
     always fit. */

  [class*="usg_"][class$="_statsRow"] {
    flex-direction: column !important;
  }
  [class*="usg_"][class$="_stat"] {
    flex: 0 0 auto !important;
    width: 100% !important;
    min-width: 0 !important;
  }

  /* ---------- dsh-web-ui polish: settings sheet ----------
     The official dialog is a desktop two-column form; on a phone the
     label/control split leaves a huge dead gap and long descriptions wrap
     into tall stacks. Stack each row (text above, control full-width) and
     compact the nav tabs into an even wrap. */

  /* Nav tabs: a stable 3-per-row grid (two clean rows instead of a ragged
     wrap) with tighter cells. 目标 = panel > nav > navList。 */
  [role="dialog"][aria-modal="true"][data-shortcut-modal="settings"] > nav > :first-child {
    display: grid !important;
    grid-template-columns: repeat(3, 1fr) !important;
    gap: 6px !important;
  }
  [aria-modal="true"] [class$="_navCell"] {
    padding: 6px 8px !important;
    gap: 6px !important;
    font-size: 13px !important;
    justify-content: flex-start !important;
  }
  [aria-modal="true"] [class$="_navCell"] svg {
    width: 14px !important;
    height: 14px !important;
    flex: none !important;
  }
  /* Setting rows: text on top, control below at full width. */
  [aria-modal="true"] [class$="_section"] [class$="_row"] {
    flex-direction: column !important;
    align-items: stretch !important;
    gap: 8px !important;
  }
  [aria-modal="true"] [class$="_section"] [class$="_row"] > :first-child {
    width: 100% !important;
    max-width: none !important;
  }
  [aria-modal="true"] [class$="_section"] [class$="_row"] > :last-child {
    width: 100% !important;
    max-width: none !important;
  }
  /* Appearance mode group: give the cube row a consistent bordered
     segmented look (the official borders differ per state). */
  [aria-modal="true"] [class$="_cubeRow"] > * {
    border: 1px solid var(--dsw-alias-border-l1, rgba(0, 0, 0, .12)) !important;
  }

  /* ---------- dsh-web-ui polish: explorer sheet ----------
     The aionui explorer was designed for a desktop side column: compact the
     header, search box and tree rows so a phone shows more entries, and pad
     the scroll bottom so the last row never sits flush on the edge. */

  [data-aionui-explorer-col] [class$="_tabBar"] {
    height: 36px !important;
  }
  [data-aionui-explorer-col] [class$="_tabBtn"],
  [data-aionui-explorer-col] [class$="_tabBtnActive"] {
    padding: 0 12px !important;
    font-size: 13px !important;
  }
  [data-aionui-explorer-col] [class$="_searchBox"] {
    height: 32px !important;
    font-size: 13px !important;
  }
  [data-aionui-explorer-col] [class$="_treeRow"] {
    height: 30px !important;
    font-size: 13px !important;
  }
  [data-aionui-explorer-col] [class$="_treeRow"] svg {
    width: 14px !important;
    height: 14px !important;
  }
  [data-aionui-explorer-col] [class$="_scrollArea"] {
    padding-bottom: 28px !important;
  }

  /* ---------- dsh-web-ui polish: drawer footer ----------
     The injected footer actions (Files + Session log) become two equal pill
     buttons instead of text-width capsules. */

  /* The official footerActions row also hosts the remote-web-ui entry
     row (two icon buttons); without wrapping the two groups squeeze each
     other on one line. Wrap so each group gets its own full-width row. */
  [data-mobile-nav="frame"] [class$="_footerActions"] {
    flex-wrap: wrap !important;
    gap: 6px !important;
  }
  [data-mobile-nav="drawer-actions"] {
    width: 100% !important;
  }
  [data-mobile-nav="drawer-actions"] > button {
    flex: 1 1 0 !important;
    padding: 0 8px !important;
    white-space: nowrap !important;
  }

  /* ---------- dsh-web-ui polish: floating pet ----------
     The whale-girl pet (dsh-pet) floats at the viewport corner with a
     persisted, draggable position. On phones the pet is scaled down so
     it does not dominate the screen; the plugin's own drag + persist
     still work (the position itself is left alone — the mobile default
     position is seeded via the pet API to just above the composer).

     与上面 z-index 段同一个 0.2.3-alpha.4 原因：pet 若改用 useDocumentPortal
     挂载，它的根就会落进 [data-document-portal] wrapper 里，body > X 落空。
     两套写法并存，新旧宿主都命中。 */
  body > [class$="_float"]:has([class$="_sprite"][role="button"]),
  body > [data-document-portal] > [class$="_float"]:has([class$="_sprite"][role="button"]) {
    transform: scale(.66);
    transform-origin: bottom right;
  }
  /* While a modal dialog (settings sheet / export) owns the screen the pet
     floats ABOVE it and covers the dialog content; modal semantics say the
     background is inert, so hide the pet for the modal's lifetime. */
  body:has([aria-modal="true"]) > [class$="_float"]:has([class$="_sprite"][role="button"]),
  body:has([aria-modal="true"]) > [data-document-portal] > [class$="_float"]:has([class$="_sprite"][role="button"]) {
    display: none !important;
  }

  /* ---------- dsh-web-ui polish: conversation stats line ----------
     The official session-status row (turns / steps / LLM time / TTFT /
     cache) is long. The client marks the exact row with
     [data-mobile-nav="stats"] (text-anchored, hashed classes can't be
     targeted). Layout: ONE fixed-height (28px) flex strip that scrolls
     horizontally — the full metrics stream stays reachable by swiping,
     the row never grows vertically, no ellipsis or fade, 12px gaps
     between metric groups, a 2px scrollbar as the swipe affordance. */

  [data-mobile-nav="stats"] {
    display: flex !important;
    flex-flow: row nowrap !important;
    align-items: center !important;
    width: 100% !important;
    max-width: 100% !important;
    min-width: 0 !important;
    height: 28px !important;
    min-height: 28px !important;
    max-height: 28px !important;
    box-sizing: border-box !important;
    white-space: nowrap !important;
    overflow-x: auto !important;
    overflow-y: hidden !important;
    -webkit-overflow-scrolling: touch;
    overscroll-behavior-x: contain;
    scrollbar-width: thin !important;
    scrollbar-color: var(--dsw-alias-border-l1, rgba(0, 0, 0, .28)) transparent !important;
    padding: 0 0 4px !important;
    line-height: 20px !important;
    font-size: 12px !important;
  }
  [data-mobile-nav="stats"]::-webkit-scrollbar {
    height: 2px !important;
  }
  [data-mobile-nav="stats"]::-webkit-scrollbar-thumb {
    background: var(--dsw-alias-label-tertiary, rgba(0, 0, 0, .3)) !important;
    border-radius: 2px !important;
  }
  [data-mobile-nav="stats"]::-webkit-scrollbar-track {
    background: transparent !important;
  }
  [data-mobile-nav="stats"] > * {
    display: flex !important;
    flex: 0 0 auto !important;
    flex-flow: row nowrap !important;
    align-items: center !important;
    width: max-content !important;
    min-width: max-content !important;
    max-width: none !important;
    white-space: nowrap !important;
    margin-right: 12px !important;
    padding: 0 !important;
  }
  [data-mobile-nav="stats"] > *:last-child {
    margin-right: 0 !important;
  }
  [data-mobile-nav="stats"] * {
    white-space: nowrap !important;
  }

  /* ---------- hero composer on mobile ----------
     The official hero card carries a 2-line textarea plus a tall tool row,
     which reads oversized on a phone. Tighten the empty-state rhythm: keep
     the official centered hero, shrink the textarea line box, slim the card
     padding and the tool row, and close the gap under the headline. */

  [data-phase="hero"] [class$="_card"]:has(textarea) {
    padding-top: 6px !important;
    gap: 8px !important;
  }
  /* The official composer autosizes the textarea and writes an inline
     height (2 lines on the hero empty state) on the textarea's scroll/grow
     wrappers. :placeholder-shown lets us collapse the EMPTY state to one
     line with !important; as soon as the user types, the pseudo-class no
     longer matches and the autosizer's inline height takes over again — so
     multi-line growth keeps working. */
  [data-phase="hero"] textarea:placeholder-shown {
    height: 28px !important;
  }
  [data-phase="hero"] [class$="_card"]:has(textarea:placeholder-shown) > [class$="_scroll"],
  [data-phase="hero"] [class$="_card"]:has(textarea:placeholder-shown) [class$="_grow"] {
    height: 28px !important;
  }
  [data-phase="hero"] [class$="_card"]:has(textarea) > [class$="_row"] {
    padding-top: 2px !important;
  }
  [data-phase="hero"] [class$="_headline"] {
    line-height: 1.15 !important;
    margin-bottom: 0 !important;
  }
  [data-phase="hero"] [class$="_stack"] {
    gap: 0 !important;
  }

  /* ---------- landscape / very narrow screens ---------- */
  /* Landscape phones: the notches sit on the left/right edges. Push the
     frame content (and the composer) clear of them; the drawer is
     absolutely positioned and keeps its own background, so it may still
     span the full frame. */
  @media (orientation: landscape) {
    [data-mobile-nav="frame"] {
      padding-left: env(safe-area-inset-left, 0px) !important;
      padding-right: env(safe-area-inset-right, 0px) !important;
    }
    [data-phase] [class$="_composerStack"] {
      padding-left: env(safe-area-inset-left, 0px) !important;
      padding-right: env(safe-area-inset-right, 0px) !important;
    }
  }

  /* 320px-class screens: the settings nav tabs (3 columns) squeeze the
     labels; drop to 2 columns so every tab stays legible. */
  @media (max-width: 359px) {
    [role="dialog"][aria-modal="true"][data-shortcut-modal="settings"] > nav > :first-child {
      grid-template-columns: repeat(2, 1fr) !important;
    }
  }

  /* prefers-reduced-motion: keep every navigation surface's transitions off
     — the drawer slide, backdrop fade and both bottom sheets' rise. (The
     WAAPI replay for the sheets is guarded in mobile-apply.tsx; CSS rules
     cannot reach those programmatic animations.) */
  @media (prefers-reduced-motion: reduce) {
    [data-mobile-nav="frame"] [class*="_sidebarCol"] {
      transition: none !important;
    }
    [data-mobile-nav="backdrop"],
    [data-aionui-explorer-col],
    [data-aionui-preview-col] {
      animation: none !important;
    }
  }
}
/* ---------- desktop: the mobile controls must never appear ---------- */

@media (min-width: 1024px) {
  [data-mobile-nav="toggle"],
  [data-mobile-nav="files"],
  [data-mobile-nav="fab"],
  [data-mobile-nav="backdrop"],
  [data-mobile-nav="session-log"],
  [data-mobile-nav="explorer"],
  [data-mobile-nav="menu"],
  [data-mobile-nav="phone-access-entry"],
  [data-mobile-nav="drawer-actions"] {
    display: none !important;
  }
  /* 全屏配置页在宽屏下让位给 index.jsx 的居中卡片对话框：同一份设置内容不能
     同时出现两遍（宽屏用户会看到卡片上又叠一层全屏页）。 */
  [data-mobile-nav="phone-access"] {
    display: none !important;
  }
}

/* ---------- 移动端「添加工作区」入口隐藏（issue #17，#205 起按宿主类型判定） ----------
 * 只在桌面宿主的窄屏隐藏（系统文件选择器，手机点了必失败）；dsh web CLI / Linux
 * 用网页文件选择器，手机上仍可用，因此保留入口。判定逻辑在 add-workspace.ts，这里
 * 只是样式兜底；下拉菜单里的纯文本项由 MutationObserver 按文案隐藏。 */
@media (max-width: 1023px) {
  /* 图标按钮的 aria-label 随语言变化（zh「添加工作区」/ en「Add workspace」），两种都覆盖。 */
  button[aria-label="添加工作区"],
  button[aria-label="添加工作区…"],
  button[aria-label="Add workspace"],
  button[aria-label="Add workspace…"] {
    display: none !important;
  }
}

/* ---------- mobile: stop iOS Safari forced zoom on input focus ----------
 * Inputs are rendered with inline fontSize 13-14px, below the 16px threshold
 * that makes iOS Safari zoom the whole page on focus (and never recover).
 * Force the safe 16px minimum on narrow viewports only, so desktop keeps its
 * tighter metrics. !important is required to beat the inline styles.
 * 移植上游 8d5b3fa。 */
@media (max-width: 1024px) {
  input,
  textarea,
  [contenteditable="true"] {
    font-size: 16px !important;
  }
}

/* ---------- kill a competing full-screen mask (88605d9 / issue #67) ----------
   @linxin666/dsh-web-ui-all ships its own mobile drawer, and part of it is

     [data-dsh-frame]:not([data-sidebar-collapsed])::after {
       content: ""; position: fixed; inset: 0; z-index: 1050;
       background: rgb(0 0 0 / 24%);
     }

   The pseudo-element belongs to the frame we already mark, and the frame
   carries only "position: relative" with z-index auto — no stacking context
   — so this mask competes with the drawer in the parent stacking context
   and, at 1050, paints over it. It covers the whole viewport, so every tap
   on a session row lands on the mask instead: the drawer opens but nothing
   inside it can be pressed, and the page behind cannot be scrolled.
   Removing it is safe: the mobile stylesheet already renders its own
   backdrop, and tapping outside the drawer is handled in JS.

   The attribute selector is repeated on purpose. Their rule has the same
   specificity (0,2,1) once ours is written the obvious way, and plugin
   stylesheets are injected in load order, so a tie would be decided by
   whichever plugin happened to load last. Doubling the attribute makes it
   (0,3,1) and deterministic. */
[data-mobile-nav="frame"][data-mobile-nav="frame"]:not([data-sidebar-collapsed])::after {
  content: none !important;
}
`
