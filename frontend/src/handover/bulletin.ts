// 旧「现场简报编辑台」(desk.js + bulletin.js) 的读阅渲染语义，迁移到工作台后继续复用：
//
// - 只放行 P / EM / STRONG / BR 四种排版标签；
// - 放行标签也会重建为全新元素，不复制任何属性（因此 span 上的 title、
//   以及任何标签上的属性都不会进入成品正文）；
// - 其余元素（普通 span、title 元素等）解包，仅保留其中的文字与受管子节点；
// - 文本节点原样保留。
//
// 该实现与旧脚本逐行对应，保证同一批旧稿在书签页和工作台读阅版里排版一致。

export const BULLETIN_ALLOWED_TAGS = new Set(['P', 'EM', 'STRONG', 'BR'])

export function copyBulletinNode(node: Node): Node {
  if (node.nodeType === Node.TEXT_NODE) {
    return document.createTextNode((node as Text).data ?? '')
  }
  const element = node as Element
  const result: Element | DocumentFragment = BULLETIN_ALLOWED_TAGS.has(element.nodeName)
    ? document.createElement(element.nodeName.toLowerCase())
    : document.createDocumentFragment()
  for (const child of Array.from(node.childNodes)) {
    result.append(copyBulletinNode(child))
  }
  return result
}

/** 把旧稿 HTML 以白名单方式渲染进 container（替换其全部子节点）。 */
export function renderBulletinInto(container: HTMLElement, text: string): void {
  const input = document.createElement('template')
  input.innerHTML = text
  container.replaceChildren(copyBulletinNode(input.content))
}

/** 返回净化后的读阅版 HTML 字符串（用于公开清单/回执等需要携带排版的场合）。 */
export function bulletinReadingHtml(text: string): string {
  const wrap = document.createElement('div')
  renderBulletinInto(wrap, text)
  return wrap.innerHTML
}

/** 读阅版的纯文本，供核对与断言使用。 */
export function bulletinPlainText(text: string): string {
  const wrap = document.createElement('div')
  renderBulletinInto(wrap, text)
  return wrap.textContent ?? ''
}

/** 旧编辑台保存在本浏览器的简报原文键名。 */
export const OLD_DESK_STORAGE_KEY = 'field-bulletin'

export function readOldDeskDraft(): string | null {
  try {
    return window.localStorage.getItem(OLD_DESK_STORAGE_KEY)
  } catch {
    return null
  }
}
