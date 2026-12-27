import { posix } from 'node:path'
import type { Snapshot } from './snapshot.ts'

export function resolveLink(file: string, href: string) {
  const url = href.trim()
  if (/^(?:[a-z][a-z0-9+.\-]*:|\/)/i.test(url)) return
  try {
    const hash = url.indexOf('#')
    const path = decodeURIComponent((hash < 0 ? url : url.slice(0, hash)).split('?')[0])
    const id = hash < 0 ? '' : decodeURIComponent(url.slice(hash + 1))
    const target = path ? posix.join(posix.dirname(file), path).replace(/\/$/, '') : file
    if (
      path.startsWith('/') ||
      path.includes('\\') ||
      target === '..' ||
      target.startsWith('../') ||
      path.includes('\0')
    )
      return { error: 'outside-root' as const }
    return { target, id }
  } catch {
    return { error: 'invalid-url' as const }
  }
}

export interface Problem {
  file: string
  line: number
  href: string
  issue: 'outside-root' | 'invalid-url' | 'broken-file' | 'broken-anchor' | 'duplicate-anchor'
}
export function check(s: Snapshot) {
  const issues: Problem[] = []
  for (const page of s.pages.values()) {
    const { file } = page
    for (const [id, entries] of page.ids) {
      if (entries.length > 1)
        issues.push({ file, line: entries[1].line, href: '#' + id, issue: 'duplicate-anchor' })
    }
    for (const { line, href } of page.links) {
      const r = resolveLink(file, href)
      if (!r) continue
      const note = (issue: Problem['issue']) => issues.push({ file, line, href, issue })
      if (r.error) {
        note(r.error)
        continue
      }
      let target = r.target
      if (s.dirs.has(target)) {
        if (!r.id) continue
        target =
          [...s.pages.keys()].find(
            (f) => posix.dirname(f) === target && /^readme\.(md|markdown)$/i.test(posix.basename(f)),
          ) ?? target
        if (s.dirs.has(target)) {
          note('broken-anchor')
          continue
        }
      }
      if (!s.files.has(target)) note('broken-file')
      else if (r.id && s.pages.has(target) && !s.pages.get(target)!.ids.has(r.id)) note('broken-anchor')
    }
  }
  return issues
}
