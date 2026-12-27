import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { Address, Page } from './markdown.ts'
import type { Snapshot } from './snapshot.ts'
import type { Change } from './match.ts'
import { preview } from './patch.ts'
import { english } from './language.ts'

interface Option {
  key: string
  target: Address
  after: string
  reasons: string[]
  patch: string
}
export interface Row {
  old: Address
  before: string
  issue: Change['issue']
  confidence: Change['confidence']
  notes: string[]
  options: Option[]
}
function digest(...parts: unknown[]) {
  return createHash('sha256').update(JSON.stringify(parts)).digest('hex')
}
function fingerprint(s: Snapshot) {
  return digest(s.revision, [...s.pages].map(([path, p]) => [path, digest(p.raw)]).sort())
}
function excerpt(page: Page, line: number) {
  return page.raw
    .split(/\r?\n/)
    .slice(line - 1, line + 5)
    .join('\n')
    .slice(0, 520)
}
export function buildRows(base: Snapshot, head: Snapshot, changes: Change[]): Row[] {
  const revision = digest(fingerprint(base), fingerprint(head))
  return changes.map((c) => {
    const page = base.pages.get(c.old.file)!
    const options = c.candidates.map((candidate) => {
      const t = candidate.target
      const destination = head.pages.get(t.file)!
      const manual = { ...c, notes: [] as string[], patchable: true, candidates: [candidate] }
      const patch =
        c.issue === 'missing' && page.ids.get(c.old.id)?.length === 1 ? preview(head, [manual]) : ''
      return {
        key: digest(revision, c.old, t, patch),
        target: t,
        after: excerpt(destination, t.line),
        reasons: [...candidate.reasons, ...manual.notes].map(english),
        patch,
      }
    })
    return {
      old: c.old,
      before: excerpt(page, c.old.line),
      issue: c.issue,
      confidence: c.confidence,
      notes: c.notes.map(english),
      options,
    }
  })
}

// Only the regenerated patch may leave the CLI. Never use paths or patch text from a decision file.
export function selected(rows: Row[], filename: string) {
  const choice = JSON.parse(readFileSync(filename, 'utf8'))
  if (choice?.version !== 1 || choice?.decision !== 'approve' || typeof choice?.key !== 'string')
    throw Error('Expected a single approved selection')
  const hits = rows.flatMap((r) => r.options).filter((o) => o.key === choice.key && o.patch)
  if (hits.length !== 1) throw Error('Stale or invalid selection. Review both snapshots again.')
  return hits[0]
}
