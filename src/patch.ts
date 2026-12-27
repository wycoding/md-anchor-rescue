import { posix } from 'node:path'
import { createTwoFilesPatch } from 'diff'
import { parsePage, type Page } from './markdown.ts'
import type { Change } from './match.ts'
import type { Snapshot } from './snapshot.ts'
import { resolveLink } from './links.ts'

export function safePath(file: string) {
  return (
    file.length > 0 &&
    !/[\u0000-\u001f\u007f-\u009f:"\\\u202a-\u202e\u2066-\u2069]/.test(file) &&
    file
      .split('/')
      .every((part) => part && !['.', '..', '.git'].includes(part.toLowerCase()) && !part.endsWith(' '))
  )
}
function encode(value: string) {
  return encodeURIComponent(value).replace(/[!'()*]/g, (x) => '%' + x.charCodeAt(0).toString(16))
}
function destination(c: Change) {
  const at = c.candidates[0].target
  const path = posix.relative(posix.dirname(c.old.file), at.file)
  return path.split('/').map(encode).join('/') + '#' + encode(at.id)
}
function insert(page: Page, changes: Change[]) {
  const eol = page.raw.includes('\r\n') ? '\r\n' : '\n'
  const bom = page.raw.startsWith('\uFEFF') ? '\uFEFF' : ''
  const lines = page.raw.slice(bom.length).split('\n')
  const appendix: string[] = []
  for (const c of changes) {
    const anchor = `<a name="${c.old.id}"></a>`
    const t = c.candidates[0].target
    if (page.file === t.file) {
      lines[t.line - 1] = anchor + eol + eol + lines[t.line - 1]
    } else {
      const label = t.title.replace(/[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]/g, '\\$&')
      appendix.push(`${anchor}[→ ${label}](<${destination(c)}>)`)
    }
  }
  let result = bom + lines.join('\n')
  if (appendix.length) {
    if (result && !result.endsWith('\n')) result += eol
    if (result && !result.endsWith(eol + eol)) result += eol
    result += appendix.join(eol + eol) + eol
  }
  return result
}

// Reparse before offering a patch. An unclosed fence or HTML block may swallow new markup.
function verified(page: Page, updated: Page, changes: Change[]) {
  const headings = (p: Page) => JSON.stringify(p.sections.map((s) => [s.at.id, s.at.title, s.level]))
  if (headings(page) !== headings(updated) || updated.ids.size !== page.ids.size + changes.length)
    return false
  for (const [id, entries] of page.ids) if (updated.ids.get(id)?.length !== entries.length) return false
  return changes.every((c) => {
    const t = c.candidates[0].target
    const entries = updated.ids.get(c.old.id)
    if (entries?.length !== 1 || entries[0].kind !== 'alias') return false
    if (t.file === page.file) return updated.ids.get(t.id)?.[0].line === entries[0].line + 2
    return updated.links.some((l) => {
      const r = resolveLink(page.file, l.href)
      return l.line === entries[0].line && r?.target === t.file && r.id === t.id
    })
  })
}

function decline(c: Change, why: string) {
  c.confidence = 'review'
  c.patchable = false
  c.notes.push(why)
}
export function preview(head: Snapshot, changes: Change[]) {
  const groups = new Map<Page, Change[]>()
  for (const c of changes.filter((x) => x.patchable)) {
    const t = c.candidates[0].target
    const page = head.pages.get(c.old.file)
    if (
      !page ||
      page.ids.has(c.old.id) ||
      head.pages.get(t.file)?.ids.get(t.id)?.length !== 1 ||
      t.kind !== 'heading' ||
      c.old.kind !== 'heading' ||
      c.issue !== 'missing'
    ) {
      decline(c, '入口冲突或版本已变')
      continue
    }
    if (
      !safePath(page.file) ||
      !safePath(t.file) ||
      /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(t.title) ||
      /["&<>\s]/.test(c.old.id) ||
      /\r(?!\n)/.test(page.raw)
    ) {
      decline(c, '特殊字符或换行需人工处理')
    } else if (page.file === t.file && !page.sections.find((s) => s.at === t)?.topLevel) {
      decline(c, '嵌套或 HTML 标题需手动插入')
    } else groups.set(page, [...(groups.get(page) ?? []), c])
  }
  let patch = ''
  for (const [page, group] of groups) {
    const text = insert(page, group)
    if (!verified(page, parsePage(page.file, text), group)) {
      for (const c of group) decline(c, '补丁重解析未通过')
      continue
    }
    patch += filePatch(page, text)
  }
  return patch
}
export function filePatch(page: Page, text: string) {
  if (!safePath(page.file)) throw Error('Unsafe patch path')
  return createTwoFilesPatch('a/' + page.file, 'b/' + page.file, page.raw, text, '', '', {
    context: 3,
    headerOptions: { includeIndex: false, includeUnderline: false, includeFileHeaders: true },
  })
}
