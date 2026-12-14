import { useCallback, useEffect, useRef, useState } from 'react'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { PanelLeftIcon } from './icons.ts'
import { NS } from './locales.ts'

/** Full props for the drawer top-menu phone-access entry. */
export interface MobilePhoneAccessProps extends PropsRuntime<'shell.overlay'>, PropsLocale<typeof NS> {
  /** 渲染「手机访问」配置页正文（复用 index.jsx 的 PocketSettingsTab）。 */
  renderSettings: () => unknown
  /** 绑定 ctx.layout.toggleSidebar()：打开配置页的同时收起抽屉让出屏幕。 */
  toggleSidebar: () => void
}

/**
 * `react-dom` 的 createPortal，取不到就退化为「原地渲染」。
 *
 * 本插件包没有 react-dom 依赖，它是 DSH 客户端模块系统在运行时提供的
 * （@deepseek-ai/dsh-client-ui-react 的 provides 里声明了 "react-dom"），
 * 所以构建时标成 external、这里用 require 惰性取。不写顶层 import 的原因：
 * 一旦某个宿主没提供该模块，顶层 import 会让**整个 shell.overlay 插槽**在
 * 加载期就崩掉（icons.ts 注释里记着的那类 React #130 事故），而这里只是
 * 一个入口按钮，不该有这种杀伤半径。
 *
 * 退化路径仍然可用：配置页原地渲染在抽屉顶栏的容器里，形态由 CSS 保证
 * （position:fixed 让它照样铺满视口）—— 位置难看，但功能不丢。
 */
const createPortal = ((): ((node: unknown, container: Element) => unknown) | null => {
  try {
    // eslint-disable-next-line no-undef
    const mod = typeof require === 'function' ? require('react-dom') : null
    const fn = (mod as { createPortal?: unknown } | null)?.createPortal
    return typeof fn === 'function' ? (fn as (node: unknown, container: Element) => unknown) : null
  } catch {
    return null
  }
})()

/** 与 shell 的 SIDEBAR_AUTO_COLLAPSE 同一断点（viewport < 1024）。 */
const MOBILE_QUERY = '(max-width: 1023px)'

/**
 * 挂到容器上：有 createPortal 就 portal（脱离抽屉的层叠上下文），
 * 没有就原地渲染，绝不抛错。
 */
function portal(node: unknown, container: Element): unknown {
  return createPortal === null ? node : createPortal(node, container)
}

/** 窄屏断点的实时 matchMedia。宽屏下本组件整体不挂载。 */
function useMobile(): boolean {
  const [mobile, setMobile] = useState(() => window.matchMedia(MOBILE_QUERY).matches)
  useEffect(() => {
    const query = window.matchMedia(MOBILE_QUERY)
    const onChange = (event: MediaQueryListEvent) => setMobile(event.matches)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])
  return mobile
}

/** 抽屉顶部那颗开合按钮所在的横条（darwin 是 _topStrip，其余是 _logoRow）。 */
const TOP_STRIP_SELECTOR = '[class$="_topStrip"], [class$="_logoRow"]'

/** 本插件注入的菜单容器标记：既是样式钩子，也是幂等判据。 */
const MENU_ATTR = 'data-mobile-nav="menu"'

/**
 * 抽屉顶部菜单里的「手机访问」入口 + 它打开的全屏配置页。
 *
 * 为什么不去抢宿主插槽：`[data-sidebar-toggle]` 所在的横条（_topStrip/_logoRow）
 * 在 DSH 0.2.3-alpha.4 里没有任何对外插槽 —— 唯一挂在 toggle 内部的
 * `sidebar.toggle.badge` 是 single 插槽且渲染在**按钮内部**，塞进去会污染那颗
 * 开合按钮的可点区域。所以这里在 frame 上挂 MutationObserver，等横条出现后把
 * 自己的菜单容器 append 进去，位置与形态跟着那颗 toggle 走；横条被 React
 * 重建（会话切换、宿主重渲染）时观察器会重新挂载，不会留下孤儿节点。
 *
 * 为什么配置页要 portal 到 document.body：抽屉是 `position:absolute` +
 * `transform` 的层（mobile.css.ts 里 z-index 1200），任何渲染在抽屉 DOM 里的
 * 浮层都会被它一起平移、也会被「点抽屉外就关」当成抽屉内容。配置页是**页面级
 * 视图**，必须脱离抽屉的层叠上下文：portal 到 body 后它就是独立的固定层，
 * 同时靠 `data-mobile-nav="phone-access"` 进入 nav-targets 的豁免名单，
 * 抽屉的 Escape / 外部点击 / aria-modal 三条守卫都不会把它带走。
 */
export function MobilePhoneAccess({ renderSettings, toggleSidebar, t }: MobilePhoneAccessProps) {
  const mobile = useMobile()
  const [open, setOpen] = useState(false)
  const [host, setHost] = useState<HTMLElement | null>(null)
  const restoreFocus = useRef<Element | null>(null)

  // 宽屏不挂载：桌面端走 index.jsx 的 footer 宽行入口 + 居中卡片对话框，
  // 这里再多一份会让同一份设置内容出现两遍。
  useEffect(() => {
    if (!mobile) setOpen(false)
  }, [mobile])

  // 把入口挂进抽屉顶栏。窄屏标记（data-mobile-nav="frame"）由 MobileNavOverlay
  // 负责，这里只等它出现后再找横条，避免在桌面布局上误挂。
  useEffect(() => {
    if (!mobile) return () => {}
    let cancelled = false
    let container: HTMLElement | null = null
    let strip: HTMLElement | null = null

    const detach = (): void => {
      container?.remove()
      container = null
      strip = null
      setHost(null)
    }

    const attach = (): void => {
      if (cancelled) return
      const frame = document.querySelector('[data-mobile-nav="frame"]')
      if (frame === null) {
        detach()
        return
      }
      const next = frame.querySelector<HTMLElement>(TOP_STRIP_SELECTOR)
      if (next === null) {
        detach()
        return
      }
      // 已经在同一个横条里就不再动它：MutationObserver 会在每次 DOM 变动时
      // 回调，反复 appendChild 会让 React 每次重渲染都重建整棵子树。
      if (container !== null && strip === next && next.contains(container)) return
      detach()
      strip = next
      container = document.createElement('div')
      container.setAttribute('data-mobile-nav', 'menu')
      next.appendChild(container)
      setHost(container)
    }

    attach()
    const observer = new MutationObserver(attach)
    observer.observe(document.body, { childList: true, subtree: true })
    return () => {
      cancelled = true
      observer.disconnect()
      detach()
    }
  }, [mobile])

  const close = useCallback(() => setOpen(false), [])

  // Esc 关页 + 焦点归还。捕获期注册：抽屉自己的 Escape 守卫也在捕获期，
  // 但那条守卫先查 MODAL_DIALOG_SELECTOR，配置页不在其中，所以两边不会打架
  // —— 见 nav-targets.mjs 里对 PHONE_ACCESS_SELECTOR 的豁免说明。
  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => document.removeEventListener('keydown', onKeyDown, true)
  }, [open])

  // 打开时记住触发元素，关闭后还焦点；同时锁住底层滚动，否则手指在配置页上
  // 滑动会穿透到抽屉/会话列表（iOS 上尤其明显）。
  useEffect(() => {
    if (!open) return
    restoreFocus.current = document.activeElement
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previousOverflow
      const target = restoreFocus.current as HTMLElement | null
      try {
        target?.focus?.()
      } catch {
        /* 元素可能已随抽屉卸载 */
      }
    }
  }, [open])

  const label = t('phoneAccess')
  // 打开配置页 + 收起抽屉，顺序在**同一个 onClick** 里完成。
  //
  // 为什么不让抽屉的导航规则去关：那条规则跑在 document 的**捕获期**，
  // 会在 React 收到 click 之前就把抽屉收掉 → 侧边栏（连同这个按钮）被卸载 →
  // 本次 click 再也到不了 React，setOpen(true) 永远不执行，表现是「点一下没反应」。
  // 由按钮自己收尾就没有这个竞态：setOpen 先把 portal 层挂到 body（与抽屉无关），
  // 再 toggleSidebar 收起抽屉。
  const openPage = (): void => {
    setOpen(true)
    toggleSidebar()
  }

  const entry = (
    <button
      type="button"
      data-mobile-nav="phone-access-entry"
      aria-label={label}
      title={label}
      onClick={openPage}
    >
      {PanelLeftIcon ? <PanelLeftIcon size={16} /> : '📱'}
    </button>
  )

  if (!mobile) return null
  return (
    <>
      {host !== null && portal(entry, host)}
      {open && portal(
        <div
          data-mobile-nav="phone-access"
          role="dialog"
          aria-modal="true"
          aria-label={label}
        >
          <header data-mobile-nav="phone-access-bar">
            <button
              type="button"
              data-mobile-nav="phone-access-close"
              aria-label={t('phoneAccessBack')}
              title={t('phoneAccessBack')}
              autoFocus
              onClick={close}
            >
              <span aria-hidden="true">‹</span>
              <span>{t('phoneAccessBack')}</span>
            </button>
            <strong>{label}</strong>
            {/* 右侧留一个与返回键等宽的占位，标题才是真居中 */}
            <span data-mobile-nav="phone-access-spacer" aria-hidden="true" />
          </header>
          <div data-mobile-nav="phone-access-body">{renderSettings()}</div>
        </div>,
        document.body,
      )}
    </>
  )
}
