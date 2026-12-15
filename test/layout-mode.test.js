// 布局模式判定（issue #74）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolveLayout, persistLayoutFromUrl, readStoredLayout } from '../client/mobile/layout-mode.mjs';

test('resolveLayout: URL desktop 优先于一切', () => {
  assert.equal(resolveLayout({ urlValue: 'desktop', stored: 'mobile', narrowMatch: true }), 'desktop');
  assert.equal(resolveLayout({ urlValue: 'desktop', stored: 'desktop', narrowMatch: false }), 'desktop');
});

test('resolveLayout: URL mobile 优先于一切（含宽屏）', () => {
  // 用户在 1920px 宽屏设备上显式选 mobile → 强制 mobile（即使 matchMedia 判 wide）
  assert.equal(resolveLayout({ urlValue: 'mobile', stored: 'desktop', narrowMatch: false }), 'mobile');
});

test('resolveLayout: URL auto 无视已存偏好（#251）', () => {
  // 显式 ?dsh-layout=auto 语义高于一切：无视已存偏好、直接按视口走。
  assert.equal(resolveLayout({ urlValue: 'auto', stored: 'desktop', narrowMatch: true }), 'mobile');
  assert.equal(resolveLayout({ urlValue: 'auto', stored: 'desktop', narrowMatch: false }), 'desktop');
  assert.equal(resolveLayout({ urlValue: 'auto', stored: 'invalid', narrowMatch: true }), 'mobile');
});

test('resolveLayout: 无 URL 参数时用已存偏好；mobile 只对窄屏生效（#228/#251）', () => {
  // 存过 desktop：任何视口都尊重（#74 主场景）
  assert.equal(resolveLayout({ urlValue: '', stored: 'desktop', narrowMatch: true }), 'desktop');
  // 存过 mobile：只在当前视口确实窄屏时生效 —— 宽屏浏览器误存 mobile 不应被永久钉住
  assert.equal(resolveLayout({ urlValue: '', stored: 'mobile', narrowMatch: true }), 'mobile');
  assert.equal(resolveLayout({ urlValue: '', stored: 'mobile', narrowMatch: false }), 'desktop');
  // 非法值忽略
  assert.equal(resolveLayout({ urlValue: '', stored: 'invalid', narrowMatch: true }), 'mobile');
});

test('persistLayoutFromUrl: 无 URL 参数不再清掉已存偏好（#251）', () => {
  // 用内存 stub 模拟 localStorage
  const store = new Map([['dsh-pocket.layout', 'desktop']]);
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  try {
    // 普通访问（无参数）：保留已存偏好 —— 旧实现会 removeItem，导致「下次无参数也走同样布局」从未生效
    assert.equal(persistLayoutFromUrl(''), 'desktop', '无参数访问应保留已存偏好');
    assert.equal(store.get('dsh-pocket.layout'), 'desktop');
    // 显式 ?auto 仍可清除
    assert.equal(persistLayoutFromUrl('auto'), '', '显式 auto 应清除偏好');
    assert.equal(store.has('dsh-pocket.layout'), false);
    // 显式 desktop/mobile 写入
    assert.equal(persistLayoutFromUrl('mobile'), 'mobile');
    assert.equal(persistLayoutFromUrl('desktop'), 'desktop');
  } finally {
    delete globalThis.localStorage;
  }
});

test('resolveLayout: 都无 → 按 matchMedia 决定', () => {
  assert.equal(resolveLayout({ urlValue: '', stored: '', narrowMatch: true }), 'mobile');
  assert.equal(resolveLayout({ urlValue: '', stored: '', narrowMatch: false }), 'desktop');
  assert.equal(resolveLayout({ urlValue: 'garbage', stored: '', narrowMatch: true }), 'mobile');
});

test('resolveLayout: URL auto 显式清掉 localStorage 后 → 走 matchMedia', () => {
  assert.equal(resolveLayout({ urlValue: 'auto', stored: '', narrowMatch: false }), 'desktop');
  assert.equal(resolveLayout({ urlValue: 'auto', stored: '', narrowMatch: true }), 'mobile');
});

test('persistLayoutFromUrl: 显式 desktop/mobile 写入 localStorage', () => {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
    removeItem: (k) => store.delete(k),
  };
  assert.equal(persistLayoutFromUrl('desktop'), 'desktop');
  assert.equal(store.get('dsh-pocket.layout'), 'desktop');
  assert.equal(persistLayoutFromUrl('mobile'), 'mobile');
  assert.equal(persistLayoutFromUrl('auto'), '');
  assert.equal(store.has('dsh-pocket.layout'), false);
  assert.equal(persistLayoutFromUrl(''), '');
  assert.equal(persistLayoutFromUrl('garbage'), '');
});

test('打包产物里带上布局模式判定的关键字', () => {
  const bundle = readFileSync(new URL('../client/client.js', import.meta.url), 'utf8');
  for (const needle of ['dsh-layout', 'dsh-pocket.layout', 'data-dsh-pocket-layout']) {
    assert.ok(bundle.includes(needle), `打包产物缺少 "${needle}" —— 先跑 npm run build:client`);
  }
});
