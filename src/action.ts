import { history } from './snapshot.ts'
import { check } from './links.ts'
import { compare } from './match.ts'

// Only structured JSON records. No annotations, network, HTML, patch writes or issue comments.
try {
  const base = process.env.INPUT_BASE ?? '',
    head = process.env.INPUT_HEAD ?? ''
  const mode = process.env['INPUT_FAIL-ON'] || 'never'
  if (
    ![base, head].every((x) => /^[a-f0-9]{40}$/.test(x)) ||
    !['never', 'changes', 'any'].includes(mode)
  )
    throw Error('Invalid inputs')
  const old = history(process.cwd(), base),
    current = history(process.cwd(), head)
  const changes = compare(old, current)
  const issues = check(current)
  const items = [
    ...changes.map((c) => ({ issue: c.issue, old: c.old, target: c.candidates[0]?.target })),
    ...issues,
  ]
  // Keep legacy runner command syntax out of untrusted strings too.
  console.log(
    JSON.stringify({ changes: changes.length, issues: issues.length, first100: items.slice(0, 100) })
      .replaceAll('#', '\\u0023')
      .replaceAll('::', '\\u003a\\u003a')
      .replace(/[\u007f-\u009f\u2028-\u202e\u2066-\u2069]/g, '?'),
  )
  if ((mode === 'changes' && changes.length) || (mode === 'any' && items.length)) process.exitCode = 1
} catch {
  console.error('Anchor comparison failed. Check SHA inputs, full local history and UTF-8 documents.')
  process.exitCode = 2
}
