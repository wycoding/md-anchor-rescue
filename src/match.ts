import type { Address, Section } from './markdown.ts'
import type { Snapshot } from './snapshot.ts'
import { resolveLink } from './links.ts'

const normalize = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
const pct = (x: number) => Math.round(x * 100) + '%'
function grams(text: string, n: number) {
  const result = new Set<string>()
  for (let i = 0; i + n <= text.length; i++) result.add(text.slice(i, i + n))
  return result
}
function overlap(a: Set<string>, b: Set<string>) {
  if (a.size > b.size) [a, b] = [b, a]
  let count = 0
  for (const x of a) if (b.has(x)) count++
  return { count, dice: (2 * count) / (a.size + b.size || 1), cover: count / (a.size || 1) }
}
function features(section: Section) {
  const body = normalize(section.body)
  const title = normalize(section.at.title)
  const links = new Set<string>()
  for (const href of section.hrefs) {
    const r = resolveLink(section.at.file, href)
    if (r?.target && r.target !== section.at.file) links.add(r.target)
  }
  return {
    section,
    body,
    title,
    links,
    words: grams(title, 2),
    terms: new Set(body.split(' ').filter((x) => x.length >= 6 && /[a-z]/.test(x))),
    descendants: grams(
      normalize(section.children.map((c) => c.at.title + ' ' + c.body.slice(0, 500)).join(' ')).slice(
        0,
        3000,
      ),
      4,
    ),
    grams: grams(body.slice(0, 4000), 4),
    children: new Set(section.children.map((c) => normalize(c.at.title)).filter(Boolean)),
    parent: normalize(section.parent?.at.title ?? ''),
  }
}
type Features = ReturnType<typeof features>
export interface Candidate {
  target: Address
  score: number
  reasons: string[]
}
export interface Change {
  issue: 'missing' | 'deleted-file' | 'suspicious' | 'collision'
  old: Address
  confidence: 'high' | 'review' | 'unmatched'
  candidates: Candidate[]
  notes: string[]
  patchable: boolean
}
function rank(a: Features, b: Features) {
  const sameTitle = !!a.title && a.title === b.title
  const sameFile = a.section.at.file === b.section.at.file
  const title = sameTitle ? 1 : overlap(a.words, b.words).dice
  const children = overlap(a.children, b.children)
  const links = overlap(a.links, b.links)
  const parent = !!a.parent && a.parent === b.parent
  const exact = !!a.body && a.body === b.body
  const body = exact ? { dice: 1, cover: 1, count: a.grams.size } : overlap(a.grams, b.grams)
  const details = overlap(a.terms, b.terms)
  const terms = details.count >= 3 && details.cover >= 0.42
  const folded = a.children.size && !a.body ? overlap(a.descendants, b.grams) : undefined
  const collapsed = folded && folded.count >= 18 && folded.cover >= 0.25
  const min = Math.min(a.body.length, b.body.length)
  const ratio = min / (Math.max(a.body.length, b.body.length) || 1)
  const evidence = body.count >= 12 && (body.dice >= 0.29 || body.cover >= 0.48)
  const structure = children.count >= 2 && children.dice >= 0.5
  const index = links.count >= 2 && links.cover >= 0.5
  const shortened =
    !!a.title &&
    !!b.title &&
    Math.min(a.title.length, b.title.length) >= 3 &&
    (' ' + a.title + ' ').includes(' ' + b.title + ' ')
  if (
    !sameTitle &&
    !evidence &&
    !terms &&
    !collapsed &&
    !structure &&
    !index &&
    !(exact && min >= 5) &&
    !(title >= 0.56 || shortened || (title >= 0.32 && sameFile))
  )
    return
  const reasons: string[] = []
  if (title > 0) reasons.push('标题 ' + pct(title))
  if (min) reasons.push('正文 ' + pct(body.dice) + '，短侧覆盖 ' + pct(body.cover))
  if (children.count) reasons.push(`共同子标题 ${children.count}/${a.children.size}`)
  if (links.count) reasons.push(`共同文档链接 ${links.count}/${a.links.size}`)
  if (terms) reasons.push('共同长词 ' + details.count)
  if (collapsed) reasons.push('原子节内容覆盖 ' + pct(folded.cover))
  if (parent) reasons.push('上级标题相同')
  if (sameFile) reasons.push('同页')
  // Distinctive shared text outranks a bare identical label. Containment alone is review-only.
  const score =
    (terms ? 0.1 * details.cover : 0) +
    (collapsed ? 0.22 * folded.cover : 0) +
    (index && sameFile && links.count >= 3 && links.cover >= 0.85 && parent ? 0.62 : 0) +
    title * 0.35 +
    (evidence || exact ? body.dice * 0.54 + body.cover * 0.23 : 0) +
    (structure ? children.dice * 0.65 : children.dice * 0.14) +
    (index ? links.cover * 0.47 : 0) +
    (parent ? 0.08 : 0) +
    (sameFile ? 0.07 : 0) +
    (shortened && !sameTitle ? 0.08 : 0)
  const textStrong =
    (exact && min >= 12) ||
    (min >= 30 &&
      ratio >= 0.78 &&
      body.dice >= (title >= 0.55 ? 0.8 : 0.93) &&
      a.body.length <= 4000 &&
      b.body.length <= 4000)
  const treeStrong =
    children.count >= 2 &&
    children.count === a.children.size &&
    children.dice >= 0.8 &&
    (sameTitle || children.count >= 3) &&
    !a.body
  const repeatedChild =
    a.section.children.length !== a.children.size || b.section.children.length !== b.children.size
  const strong =
    !repeatedChild &&
    ((textStrong && (!a.children.size || children.count === a.children.size)) || treeStrong)
  return {
    target: b.section.at,
    reasons,
    score: Math.round(score * 1000) / 1000,
    strong,
    index: index && links.count >= 3,
    exact: exact && min >= 12,
  }
}
function drift(old: Features, now: Features, peers: Features[], wasRepeated: boolean) {
  const sameBody = old.body === now.body
  const parentChanged = old.parent !== now.parent
  const treeChanged = [...old.children].some((x) => !now.children.has(x))
  if (sameBody && !parentChanged && !treeChanged) return false
  const repeated = wasRepeated || peers.filter((b) => b.title === old.title).length > 1
  const moved = peers.some(
    (b) =>
      b !== now &&
      ((old.body && b.body === old.body && !sameBody) ||
        (repeated && parentChanged && old.parent && b.parent === old.parent && b.title === old.title) ||
        (treeChanged && overlap(old.children, b.children).dice > 0.8)),
  )
  const replaced =
    old.body.length >= 30 && now.body.length >= 30 && overlap(old.grams, now.grams).dice < 0.08
  return (
    moved ||
    replaced ||
    (repeated && parentChanged && !sameBody) ||
    (repeated && (!sameBody || treeChanged) && overlap(old.grams, now.grams).dice < 0.45)
  )
}

export function compare(base: Snapshot, head: Snapshot) {
  const changes: Change[] = []
  const all = [...head.pages.values()].flatMap((p) => p.sections.filter((s) => s.at.id).map(features))
  const byAddress = new Map(all.map((f) => [f.section.at, f]))
  for (const page of base.pages.values()) {
    const next = head.pages.get(page.file)
    const peers = (next?.sections ?? []).flatMap((s) => byAddress.get(s.at) ?? [])
    const before = new Map(page.sections.map((s) => [s.at, features(s)]))
    const seen = new Set<string>()
    const repeated = new Set<string>()
    for (const { title } of before.values()) {
      if (seen.has(title)) repeated.add(title)
      seen.add(title)
    }
    for (const [id, entries] of page.ids) {
      const old = entries.find((a) => a.kind === 'heading') ?? entries[0]
      const a = before.get(old)
      const existing = next?.ids.get(id) ?? []
      let issue: Change['issue'] = next ? 'missing' : 'deleted-file'
      if (entries.length > 1 || existing.length > 1) issue = 'collision'
      else if (existing.length) {
        const current = byAddress.get(existing[0])
        if (!a || !current || !drift(a, current, peers, repeated.has(a.title))) continue
        issue = 'suspicious'
      }
      const notes: string[] = []
      if (!next) notes.push('旧文件已删除，需手动决定是否恢复原路径')
      if (issue === 'suspicious') notes.push('同一入口可能已指向不同内容')
      if (issue === 'collision') notes.push('旧址存在重名入口')
      if (!a) notes.push('自定义入口缺少可独立定位的章节')
      const ranked = a ? all.flatMap((b) => rank(a, b) ?? []).sort((x, y) => y.score - x.score) : []
      const best = ranked[0]
      const tie =
        !!ranked[1] &&
        (best.score - ranked[1].score < 0.16 ||
          ranked
            .slice(1)
            .some(
              (x) =>
                x.strong ||
                x.exact ||
                (best.index && x.index && (x.target.file === old.file || best.target.file === old.file)),
            ))
      if (tie) notes.push('多个相近候选')
      if (best && head.pages.get(best.target.file)!.ids.get(best.target.id)!.length !== 1)
        notes.push('目标入口不唯一')
      if (best && !best.strong) notes.push('仅有部分证据或正文有删改')
      // A copy that was already present may be unrelated to the removed section.
      if (best?.strong) {
        const previous = base.pages
          .get(best.target.file)
          ?.sections.find((s) => s.at.id === best.target.id)
        const target = byAddress.get(best.target)!
        if (
          previous &&
          previous.at !== old &&
          normalize(previous.body) === target.body &&
          normalize(previous.at.title) === target.title &&
          previous.children.map((c) => c.at.id).join('\n') ===
            target.section.children.map((c) => c.at.id).join('\n')
        )
          notes.push('目标在旧版已存在且内容未改，可能是保留的副本')
      }
      const confidence = best ? (best.strong && !notes.length ? 'high' : 'review') : 'unmatched'
      changes.push({
        issue,
        old,
        confidence,
        notes,
        patchable: confidence === 'high',
        candidates: ranked.slice(0, 3).map(({ target, reasons, score }) => ({ target, reasons, score })),
      })
    }
  }
  const claimed = new Map<Address, Change[]>()
  for (const c of changes.filter((x) => x.patchable)) {
    const key = c.candidates[0].target
    claimed.set(key, [...(claimed.get(key) ?? []), c])
  }
  for (const list of claimed.values())
    if (list.length > 1)
      for (const c of list) {
        c.confidence = 'review'
        c.patchable = false
        c.notes.push('多个旧章节竞争同一目标')
      }
  return changes
}
