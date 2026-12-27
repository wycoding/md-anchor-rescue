import assert from 'node:assert/strict'
import test from 'node:test'
import {
  local,
  compare,
  check,
  preview,
  parsePage,
  resolveLink,
  filePatch,
  safePath,
  english,
  history,
} from 'md-anchor-rescue/core'
import type { Address, Snapshot, Change, Page } from 'md-anchor-rescue/core'

test('package exports the typed ESM core without invoking the CLI', () => {
  const before: Snapshot = local('examples/before')
  const after: Snapshot = local('examples/after')
  const changes: Change[] = compare(before, after)
  const old: Address = changes[0].old
  assert.equal(changes.length, 5)
  assert.ok(english(changes[0].candidates[0].reasons[0]))
  assert.equal(check(after).length, 0)
  assert.ok(preview(after, changes).includes(old.id))
  const p: Page = parsePage('notes.md', '# Notes\n')
  assert.match(filePatch(p, '# New notes\n'), /^--- a\/notes.md/)
  assert.ok(safePath(p.file))
  assert.throws(() => filePatch({ ...p, file: '../outside.md' }, 'entry'), /Unsafe patch path/)
  assert.deepEqual(resolveLink('README.md', 'notes.md#notes'), { target: 'notes.md', id: 'notes' })
  assert.equal(typeof history, 'function')
})
