// 图标兼容性回归：防止 `*16` 具名导入再次让整个移动端 slot 崩溃。
//
// 真实故障（dsh 0.1.7-rc.2 真机）：移动端三个组件用具名 import 引入
// `IconPanelLeftOutline16` / `IconFolderOpenOutline16` / `IconDownloadOutline16`，
// 而新版 primitives 只导出 `IconXxxOutline`（无 `16` 后缀）。具名导入拿到
// undefined → React error #130（"组件是 undefined"）→ 整个 slot 崩溃。
//
// 三个组件分别挂在 conversation.session.header.actions / shell.overlay /
// sidebar.footer.action 三个 slot 上，一起崩掉 = 整个移动端布局从未挂载
// （没有抽屉、没有浮动按钮、没有 data-mobile-nav="frame" 标记）。用户看到的是
// 桌面三栏布局，表现为「左侧一直有一条挡着对话」—— 极易被误判成 CSS 问题。
//
// 现已统一到 `icon-compat.mjs` + `MobileIcon.tsx`（合并自上游 #161/#171）：
// 纯函数解析候选名（Regular → Medium → *16 → 无后缀），解析不到返回 null 并由
// MobileIcon 渲染文字字形兜底。这里做两层守护：
//   1. 静态：移动端组件不得**具名导入**图标（统一走 icon-compat 解析器）；
//   2. 行为：解析器在「只有新名」「只有旧名」「都没有」三种环境下都正确。

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const mobileDir = new URL('../client/mobile/', import.meta.url);
const read = (name) => readFileSync(new URL(name, mobileDir), 'utf8');

test('移动端组件不得具名导入图标（统一走 icon-compat 解析器）', () => {
  const files = readdirSync(mobileDir).filter((f) => f.endsWith('.tsx') || f.endsWith('.ts'));
  assert.ok(files.length > 0, '没扫到移动端源码，测试本身有问题');

  // icon-compat.mjs 是**解析器本身**，它的职责就是同时引用新旧两套名字；
  // icons.ts 已删除（被 icon-compat 取代）。
  const scan = files.filter((f) => f !== 'icons.ts');
  assert.ok(scan.length > 0, '除 icons.ts 外应还有其他移动端源码');

  for (const f of scan) {
    const src = read(f);
    const namedImports = [...src.matchAll(/import\s*(?:type\s*)?\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g)];
    for (const [, names, from] of namedImports) {
      if (!from.includes('dsh-client-ui-primitives')) continue;
      const bad = names
        .split(',')
        .map((s) => s.trim().split(/\s+as\s+/)[0].trim())
        .filter((s) => /^Icon\w+16$/.test(s));
      assert.equal(
        bad.length,
        0,
        `${f} 具名导入了旧版图标 ${bad.join(', ')} —— 新版 primitives 没有这些名字，` +
        '运行时会得到 undefined 并让整个 slot 崩溃。请改用 icon-compat 的解析器。',
      );
    }
    // 也不该直接从 primitives 引入任何图标（统一走 icon-compat 解析器）
    assert.ok(
      !/import\s*\{[^}]*\bIcon[A-Za-z0-9]*\b[^}]*\}\s*from\s*['"]@deepseek-ai\/dsh-client-ui-primitives['"]/.test(src),
      `${f} 不应直接从 primitives 引入图标，请统一走 icon-compat.mjs（兼容新旧两套命名）`,
    );
  }
});

// 覆盖盲区（0.2.3-alpha.4 审查发现）：上面那条只扫 client/mobile/，而
// client/index.jsx **也从 primitives 具名导入图标**。它当时导入了
// `IconRefreshOutline16` —— 新版 primitives 只导出 Regular/Medium 两档，
// `*16` 那代名字 grep = 0 命中。因为有一层 `typeof === 'function'` 守卫，
// 它不会崩，只会**静默退化成文本 ↻**（比崩溃更难发现），所以旧测试一直没拦住。
// 这里把同一约束扩到 index.jsx：名字必须真实存在于 primitives。
test('client/index.jsx 的 primitives 图标导入必须用真实存在的名字（不得再出现 *16）', () => {
  const src = readFileSync(new URL('../client/index.jsx', import.meta.url), 'utf8');
  const imports = [...src.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"]@deepseek-ai\/dsh-client-ui-primitives['"]/g)];
  assert.ok(imports.length > 0, 'index.jsx 应当从 primitives 导入（Tooltip 等）');
  const bad = [];
  for (const [, names] of imports) {
    for (const raw of names.split(',')) {
      const name = raw.trim().split(/\s+as\s+/)[0].trim();
      if (/^Icon\w+16$/.test(name)) bad.push(name);
    }
  }
  assert.deepEqual(
    bad,
    [],
    `index.jsx 导入了不存在的图标 ${bad.join(', ')} —— 新版 primitives 只有 Regular/Medium 两档，`
    + '拿到 undefined 后会静默退化成文本兜底（不崩但样式坏掉）。请改用 IconXxxOutlineRegular。',
  );
  // 反向确认：现在用的名字确实带 Regular/Medium 后缀（防再次写回无后缀或 *16 形态）
  const iconNames = imports
    .flatMap(([, names]) => names.split(',').map((s) => s.trim().split(/\s+as\s+/)[0].trim()))
    .filter((n) => /^Icon/.test(n));
  for (const name of iconNames) {
    assert.match(name, /(Regular|Medium)$/, `图标名 ${name} 应以 Regular/Medium 结尾`);
  }
});

// 三个移动端组件必须都改用 MobileIcon + resolveMobileIcons —— 只迁两个、剩一个
// 还在 import 已删除的 icons.ts，会让那个 slot 在加载期直接崩掉（这正是本文件
// 守护的那类故障）。这条守住「迁移要么全做、要么不做」。
test('三个移动端组件统一使用 MobileIcon + resolveMobileIcons', () => {
  for (const f of ['MobileNavToggle.tsx', 'MobileNavOverlay.tsx', 'MobileDrawerFooter.tsx']) {
    const src = read(f);
    assert.match(src, /from '\.\/MobileIcon\.tsx'/, `${f} 应使用 MobileIcon 组件`);
    assert.match(src, /resolveMobileIcons/, `${f} 应通过 resolveMobileIcons 解析图标`);
    assert.ok(
      !src.includes("from './icons.ts'"),
      `${f} 不能再引用已删除的 icons.ts（会加载期崩溃）`,
    );
  }
});

test('icon-compat 解析器：新名优先、旧名兜底、都没有返回 null', async () => {
  const { pickIcon, resolveMobileIcons, MOBILE_ICON_FALLBACK } = await import('../client/mobile/icon-compat.mjs');

  const NewIcon = function NewIcon() {};
  const OldIcon = function OldIcon() {};

  // 新版环境（只有 Regular）—— 真机故障场景，必须拿到图标
  assert.equal(pickIcon({ IconPanelLeftOutlineRegular: NewIcon }, ['IconPanelLeftOutlineRegular', 'IconPanelLeftOutline16']), NewIcon);
  // 旧版环境（只有 *16）—— 不能因为兼容新版就把老用户弄坏
  assert.equal(pickIcon({ IconPanelLeftOutline16: OldIcon }, ['IconPanelLeftOutlineRegular', 'IconPanelLeftOutline16']), OldIcon);
  // 两套都没有 —— 返回 null（不是 undefined），由 MobileIcon 渲染文字字形
  assert.equal(pickIcon({}, ['IconPanelLeftOutlineRegular']), null);
  // object 型组件（memo / forwardRef）也必须是可渲染图标
  const MemoIcon = { $$typeof: Symbol.for('react.memo') };
  assert.equal(pickIcon({ IconPanelLeftOutlineRegular: MemoIcon }, ['IconPanelLeftOutlineRegular']), MemoIcon);
  // 命名空间缺失/不是对象时安全降级为全 null，不抛
  for (const bad of [null, undefined, 42, 'x']) {
    const resolved = resolveMobileIcons(bad);
    assert.deepEqual(Object.values(resolved), [null, null, null]);
  }
  // 每个图标都有文字兜底字形
  for (const key of ['panelLeft', 'download', 'folderOpen']) {
    assert.ok(MOBILE_ICON_FALLBACK[key], `${key} 应有文字兜底字形`);
  }
});
