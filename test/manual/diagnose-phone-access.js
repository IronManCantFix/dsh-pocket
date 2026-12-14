// 「手机访问」全屏配置页的诊断脚本（在手机/窄屏浏览器里跑）
//
// 用法：
//   1. 窄屏（<1024px）打开 DSH Pocket 页面，展开左侧抽屉
//   2. 用 Safari 远程调试（Mac:Safari → 开发 → <你的手机> → 页面）或 Chrome
//      远程调试连上，把本文件内容整段粘进 Console 回车
//   3. 把输出贴回来
//
// 它按 task-1 的三条验收逐项判定，并把「谁盖住了谁」的层级事实打印出来 ——
// 配置页最容易出的问题是**被抽屉的层叠上下文困住**（z-index 写在抽屉内部
// 只对抽屉内部有效），单看截图会误判成"没打开"。

(function diagnosePhoneAccess() {
  const log = (label, value) => console.log(`[phone-access] ${label}:`, value);
  const box = (el) => {
    const r = el.getBoundingClientRect();
    return `x=${Math.round(r.x)} y=${Math.round(r.y)} w=${Math.round(r.width)} h=${Math.round(r.height)}`;
  };
  const layerFacts = (el) => {
    const cs = getComputedStyle(el);
    return {
      position: cs.position,
      zIndex: cs.zIndex,
      transform: cs.transform,
      display: cs.display,
      visibility: cs.visibility,
      rect: box(el),
    };
  };

  const frame = document.querySelector('[data-mobile-nav="frame"]');
  log('窄屏标记 data-mobile-nav="frame"', frame !== null);
  if (frame === null) {
    console.warn('[phone-access] 没有窄屏标记 —— 移动端布局没挂上，先查 mobile-apply 的 slot 是否注册成功');
    return;
  }

  const drawer = document.querySelector('[data-mobile-nav="frame"] [class*="_sidebarCol"]');
  const entry = document.querySelector('[data-mobile-nav="phone-access-entry"]');
  const menu = document.querySelector('[data-mobile-nav="menu"]');
  const strip = entry?.closest('[class$="_topStrip"], [class$="_logoRow"]') ?? null;
  const toggle = drawer?.querySelector('[data-sidebar-toggle]') ?? null;

  log('抽屉列', drawer !== null);
  log('顶部菜单容器 [data-mobile-nav="menu"]', menu !== null);
  log('入口按钮 [data-mobile-nav="phone-access-entry"]', entry !== null);
  if (entry !== null) {
    const cs = getComputedStyle(entry);
    log('入口几何', { rect: box(entry), w: cs.width, h: cs.height, radius: cs.borderRadius, display: cs.display });
    log('入口是否在抽屉顶栏内', strip !== null && strip.contains(entry));
    log('入口与 [data-sidebar-toggle] 是否同一行', (() => {
      if (strip === null || toggle === null) return '无法判定（缺顶栏或 toggle）';
      const a = entry.getBoundingClientRect();
      const b = toggle.getBoundingClientRect();
      const sameRow = Math.abs((a.top + a.height / 2) - (b.top + b.height / 2)) < 8;
      return { sameRow, entryCenterY: Math.round(a.top + a.height / 2), toggleCenterY: Math.round(b.top + b.height / 2) };
    })());
  } else {
    console.warn('[phone-access] 入口没挂上 —— 检查 _topStrip/_logoRow 是否已渲染（抽屉首次展开才有）');
  }

  const page = document.querySelector('[data-mobile-nav="phone-access"]');
  if (page === null) {
    log('配置页当前状态', '未打开（点一下入口再看本行应变为"已打开"）');
    return;
  }

  // ---- 配置页已打开：逐条验收 ----
  log('配置页几何', layerFacts(page));
  const r = page.getBoundingClientRect();
  log('是否铺满视口', {
    coversWidth: Math.abs(r.width - window.innerWidth) < 2,
    coversHeight: Math.abs(r.height - window.innerHeight) < 2,
    viewport: `${window.innerWidth}x${window.innerHeight}`,
  });

  // 关键：配置页必须 portal 到 body，而不是留在抽屉里。
  const portalWrapper = page.closest('[data-document-portal]');
  log('portal 容器 [data-document-portal]', portalWrapper !== null);
  log('是否仍困在抽屉内（会表现为"挤在左侧栏"）', drawer !== null && drawer.contains(page));
  log('DOM 祖先链', (() => {
    const chain = [];
    let p = page.parentElement;
    while (p !== null && chain.length < 6) {
      chain.push(`${p.tagName.toLowerCase()}${p.getAttribute('data-document-portal') !== null ? '[data-document-portal]' : ''}${p === drawer ? '(抽屉列)' : ''}`);
      p = p.parentElement;
    }
    return chain.join(' < ');
  })());

  // 层级事实：抽屉创建层叠上下文时，配置页若在里面，外层的 z-index 只按抽屉算。
  log('抽屉层叠事实', drawer === null ? null : layerFacts(drawer));
  log('配置页 z-index / position', (() => {
    const cs = getComputedStyle(page);
    return { zIndex: cs.zIndex, position: cs.position };
  })());

  // 点在最中间的元素是不是配置页自己（被别的层盖住就会是别人）。
  const cx = Math.round(window.innerWidth / 2);
  const cy = Math.round(window.innerHeight / 2);
  const top = document.elementFromPoint(cx, cy);
  log('视口中心的最上层元素', top === null ? null : `${top.tagName.toLowerCase()} ${top.getAttribute('data-mobile-nav') ?? ''} ${typeof top.className === 'string' ? top.className : ''}`);
  log('配置页是否拿到中心点击', top !== null && page.contains(top));

  // 滚动容器
  const body = page.querySelector('[data-mobile-nav="phone-access-body"]');
  log('正文滚动容器', body === null ? null : (() => {
    const cs = getComputedStyle(body);
    return { overflowY: cs.overflowY, scrollHeight: body.scrollHeight, clientHeight: body.clientHeight, canScroll: body.scrollHeight > body.clientHeight };
  })());

  // Esc 守卫：抽屉此时不该还在监听 Escape 把配置页带走。
  log('抽屉当前是否收起', frame.hasAttribute('data-sidebar-collapsed'));
  // 入口的 onClick 会先 setOpen(true) 再 toggleSidebar()，所以打开配置页后抽屉
  // 应当是收起态；若仍是展开态，说明 toggleSidebar 没生效（检查 shell.overlay 的
  // inject 是否拿到了 layout 服务）。
  log('打开配置页后抽屉是否已收起（应为 true）', frame.hasAttribute('data-sidebar-collapsed'));
  console.log('[phone-access] 手工确认：按 Esc 应只关配置页、抽屉保持收起；再点入口应能重新打开。');
})();
