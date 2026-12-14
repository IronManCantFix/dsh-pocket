/** `mobileNav` namespace dictionaries: drawer controls. */
export const NS = 'mobileNav'

/** Simplified Chinese dictionary (the key-set source of truth). */
export const zh = {
  'open': '打开目录',
  'close': '收起目录',
  'backdrop': '点击关闭目录',
  'sessionLog': '导出会话日志',
  'files': '文件浏览',
  // 「手机访问」入口的可见文字。抽屉顶部那颗是纯图标按钮，文字只进 aria-label
  // 与全屏配置页的标题栏，所以这里给的是名词短语而不是动作短语。
  'phoneAccess': '手机访问',
  'phoneAccessBack': '返回',
} as const

/** English dictionary, key-identical to the Chinese source of truth. */
export const en: Record<MobileNavKey, string> = {
  'open': 'Open directory',
  'close': 'Close directory',
  'backdrop': 'Click to close directory',
  'sessionLog': 'Session log',
  'files': 'Files',
  'phoneAccess': 'Phone access',
  'phoneAccessBack': 'Back',
}

/** Key domain of the `mobileNav` namespace (zh is the source of truth). */
export type MobileNavKey = keyof typeof zh
