import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { parse } from 'yaml'
import { local, check, parsePage } from 'md-anchor-rescue/core'

const read = (file: string) => readFileSync(file, 'utf8')
const cli = (...args: string[]) =>
  execFileSync(process.execPath, ['dist/cli.mjs', ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })

test('package metadata, CLI and changelog agree', () => {
  const manifest = JSON.parse(read('package.json'))
  const lock = JSON.parse(read('package-lock.json'))
  assert.equal(manifest.version, lock.version)
  assert.equal(manifest.version, lock.packages[''].version)
  assert.equal(manifest.version, cli('--version').trim())
  assert.equal(JSON.parse(cli('-v', '--json')).version, manifest.version)
  assert.ok(read('CHANGELOG.md').includes('## ' + manifest.version + '\n'))
  assert.equal(manifest.license, 'MIT')
  assert.equal(manifest.private, true)
})

test('both guides show the actual bookmark patch and link to the same working examples', () => {
  const patch = cli(
    'fix',
    'examples/bookmark/after',
    '--before',
    'examples/bookmark/before',
    '--preview',
  )
  const normalize = (s: string) => s.replace(/\t$/gm, '').trimEnd()
  for (const file of ['README.md', 'README.zh-CN.md']) {
    const text = read(file)
    const snippet = text.match(/```diff\n([\s\S]+?)\n```/)![1]
    assert.equal(normalize(snippet), normalize(patch))
    const links = parsePage(file, text).links.map((l) => l.href)
    for (const name of [
      'assets/logo.svg',
      'assets/demo.gif',
      'examples/bookmark/before/README.md#installation',
      'examples/bookmark/after/docs/setup.md#getting-started',
    ])
      assert.ok(links.includes(name))
  }
  assert.equal(readFileSync('assets/demo.gif').subarray(0, 6).toString(), 'GIF89a')
  assert.deepEqual(check(local('.')), [])
})

test('issue forms and the change template contain reproducible, editable prompts', () => {
  const dir = '.github/ISSUE_TEMPLATE/'
  for (const path of ['bug.yml', 'feature.yml']) {
    const form = parse(read(dir + path))
    assert.ok(form.name && form.description && form.title)
    const ids = new Set<string>()
    for (const item of form.body) {
      assert.ok(['markdown', 'input', 'textarea'].includes(item.type))
      if (item.type === 'markdown') continue
      assert.match(item.id, /^[a-z][a-z0-9_-]*$/)
      assert.ok(item.attributes.label)
      assert.ok(!ids.has(item.id))
      ids.add(item.id)
    }
    assert.ok(ids.size >= 2)
    assert.ok(form.body.some((x: { validations?: { required: boolean } }) => x.validations?.required))
  }
  assert.match(read('.github/pull_request_template.md'), /Verification/)
})

test('the example runs trusted base code and inspects the proposed object without switching to it', () => {
  const steps = parse(read('examples/anchor-review.yml')).jobs.review.steps
  assert.equal(steps[0].with.ref, '${{ github.event.pull_request.base.sha }}')
  assert.equal(steps[0].with['fetch-depth'], 0)
  assert.equal(steps[0].with['persist-credentials'], false)
  assert.match(steps[1].run, /git fetch --no-tags --no-recurse-submodules/)
  assert.match(steps[1].run, /git rev-parse FETCH_HEAD/)
  assert.doesNotMatch(steps[1].run, /checkout|switch|npm/)
  assert.equal(steps[2].uses, './')
  assert.ok(existsSync(parse(read('action.yml')).runs.main))
  assert.equal(steps[2].with.head, '${{ github.event.pull_request.head.sha }}')
})
