import MarkdownIt, { type Token } from 'markdown-it'
import Slugger from 'github-slugger'
import { Parser } from 'htmlparser2'

export interface Address {
  file: string
  id: string
  line: number
  title: string
  kind: 'heading' | 'alias'
}
export interface Section {
  at: Address
  level: number
  parent?: Section
  children: Section[]
  body: string
  hrefs: string[]
  topLevel: boolean
}
export interface Link {
  href: string
  line: number
}
export interface Page {
  file: string
  raw: string
  ids: Map<string, Address[]>
  sections: Section[]
  links: Link[]
}

const md = new MarkdownIt({ html: true })
const visible = (tokens: Token[]) =>
  tokens
    .map((t) => {
      if (['softbreak', 'hardbreak'].includes(t.type)) return ' '
      if (['text', 'code_inline'].includes(t.type)) return t.content
      return ''
    })
    .join('')

export function parsePage(file: string, raw: string): Page {
  const page: Page = { file, raw, ids: new Map(), sections: [], links: [] }
  const slugger = new Slugger()
  const source = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const masked = source.replace(/^---[ \t]*\n[\s\S]*?\n(?:---|\.\.\.)[ \t]*(?=\n|$)/, (s) =>
    s.replace(/[^\n]/g, ''),
  )
  const tokens = md.parse(masked, {})
  const stack: Section[] = []
  let current: Section | undefined
  function register(at: Address) {
    if (!at.id) return
    const list = page.ids.get(at.id) ?? []
    list.push(at)
    page.ids.set(at.id, list)
  }
  function link(href: string | undefined, line: number) {
    if (!href) return
    page.links.push({ href, line })
    current?.hrefs.push(href)
  }
  function heading(title: string, level: number, line: number, topLevel: boolean) {
    const at: Address = { file, id: slugger.slug(title), line, title, kind: 'heading' }
    while (stack.length && stack.at(-1)!.level >= level) stack.pop()
    const parent = stack.at(-1)
    current = { at, level, parent, children: [], body: '', hrefs: [], topLevel }
    parent?.children.push(current)
    stack.push(current)
    page.sections.push(current)
    register(at)
  }
  function html(fragment: string, line: number, block = false) {
    let h: { text: string; tag: string; line: number } | undefined
    let hidden = 0
    let cursor = 0,
      here = line
    const exclude = /^(?:code|pre|script|style|textarea|template)$/
    const parser = new Parser({
      onopentag(tag, attrs) {
        if (exclude.test(tag)) hidden++
        if (hidden) return
        here += fragment.slice(cursor, parser.startIndex).split('\n').length - 1
        cursor = parser.startIndex
        if (block && /^h[1-6]$/.test(tag)) h = { text: '', tag, line: here }
        for (const id of new Set([attrs.id, tag === 'a' ? attrs.name : ''])) {
          if (id) register({ file, line: here, id, title: id, kind: 'alias' })
        }
        if (tag === 'a') link(attrs.href, here)
        if (tag === 'img') link(attrs.src, here)
      },
      onclosetag(tag) {
        if (exclude.test(tag)) hidden--
        if (h?.tag === tag) {
          heading(h.text.trim(), Number(tag.slice(1)), h.line, false)
          h = undefined
        }
      },
      ontext(text) {
        if (!hidden && h) h.text += text
        else if (!hidden && current) current.body += text + ' '
      },
    })
    parser.end(fragment)
  }
  // Table cells inherit the row map. The parser omits ranges on inline cell tokens.
  let blockLine = 1
  for (const [i, t] of tokens.entries()) {
    if (t.map) blockLine = t.map[0] + 1
    let line = blockLine
    if (t.type === 'heading_open') {
      const level = Number(t.tag.slice(1))
      const title = visible(tokens[i + 1].children ?? []).trim()
      heading(title, level, line, t.level === 0)
    } else if (t.type === 'inline') {
      if (current && tokens[i - 1]?.type !== 'heading_open')
        current.body += visible(t.children ?? []) + ' '
      for (const part of t.children ?? []) {
        if (part.type === 'link_open') link(String(part.attrGet('href') ?? ''), line)
        if (part.type === 'image') link(String(part.attrGet('src') ?? ''), line)
        if (part.type === 'html_inline') html(part.content, line)
        if (part.type === 'softbreak' || part.type === 'hardbreak') line++
        else line += part.content.split('\n').length - 1
      }
    } else if (t.type === 'html_block') html(t.content, line, true)
    else if (current && (t.type === 'fence' || t.type === 'code_block')) current.body += t.content + ' '
  }
  return page
}
