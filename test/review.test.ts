import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parse } from 'yaml'
import { report } from '../src/report.ts'
import { selected, buildRows } from '../src/review.ts'
import { parsePage } from '../src/markdown.ts'
import { compare } from '../src/match.ts'
import { safePath } from '../src/patch.ts'
const old = '# Setup guide\n\nPrepare the workspace before the first build.'
const next = '# Setup\n\nOnly brief notes remain.'
function snapshots(text: string) {
  return {
    pages: new Map([['README.md', parsePage('README.md', text)]]),
    files: new Set(['README.md']),
    dirs: new Set(['.']),
  }
}
test('explicit selection cannot supply patch text or bypass snapshot, duplicate, traversal or stale checks', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'review-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const f = join(dir, 'selection.json')
  const a = snapshots(old)
  const options = (text: string) => {
    const b = snapshots(text)
    return buildRows(a, b, compare(a, b))
  }
  const rows = options(next)
  const key = rows[0].options[0].key
  writeFileSync(f, JSON.stringify({ version: 1, key, decision: 'approve', patch: 'malicious' }))
  assert.doesNotMatch(selected(rows, f).patch, /malicious/)
  assert.throws(() => selected(options(next + ' '), f), /Stale/)
  assert.throws(() => selected(options('<a name="setup-guide"></a>\n\n' + next), f))
  assert.equal(options('<a id="setup"></a>\n\n' + next)[0].options[0].patch, '')
  for (const file of [
    'a/../escape.md',
    '/root.md',
    'a\\b.md',
    'a\nb.md',
    'x/.Git/config',
    'a\u202eb.md',
  ])
    assert.equal(safePath(file), false)
  writeFileSync(f, JSON.stringify({ version: 1, key, decision: 'skip' }))
  assert.throws(() => selected(rows, f))
})

test('workflow permissions, pinned tools and local action entry', () => {
  for (const file of ['.github/workflows/ci.yml', 'examples/anchor-review.yml']) {
    const workflow = parse(readFileSync(file, 'utf8'))
    assert.deepEqual(workflow.permissions, { contents: 'read' })
    assert.ok(!JSON.stringify(workflow).includes('pull_request_target'))
    for (const job of Object.values(workflow.jobs) as any[]) {
      for (const step of job.steps) {
        if (step.uses?.startsWith('actions/')) assert.match(step.uses, /@[a-f0-9]{40}$/)
        if (step.uses?.includes('checkout')) assert.equal(step.with['persist-credentials'], false)
      }
    }
  }
  assert.deepEqual(parse(readFileSync('action.yml', 'utf8')).runs, {
    using: 'node24',
    main: 'dist/action.cjs',
  })
})

test('report data is inert, escaped and separate from the fixed renderer', () => {
  const text = '</script><img src="https://example.invalid/untrusted">'
  const a = snapshots(old + '\n\n' + text),
    b = snapshots(next)
  const html = report(buildRows(a, b, compare(a, b)))
  assert.equal(html.includes(text), false)
  assert.equal((html.match(/<script>/g) ?? []).length, 1)
  assert.match(html, /script-src 'sha256-/)
  const data = JSON.parse(html.match(/type="application\/json">([\s\S]*?)<\/script>/)![1])
  assert.ok(data.rows[0].before.includes(text))
})
test('a reviewed second choice can be selected independently and cannot bypass a collision', () => {
  const a = snapshots(old),
    b = snapshots('# Setup guide one\n\nFirst.\n\n# Setup guide two\n\nSecond.')
  const [row] = buildRows(a, b, compare(a, b))
  assert.equal(row.options.length, 2)
  assert.notEqual(row.options[0].key, row.options[1].key)
  assert.match(row.options[1].patch, /\+<a name="setup-guide"><\/a>/)
  const blocked = snapshots(
    '# Setup guide one\n\nFirst.\n\n<a name="setup-guide-two"></a>\n\n# Setup guide two\n\nSecond.',
  )
  assert.equal(buildRows(a, blocked, compare(a, blocked))[0].options[1].patch, '')
})
