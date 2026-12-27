import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
  existsSync,
  symlinkSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { local } from '../src/snapshot.ts'
import { resolveLink } from '../src/links.ts'
import type { Change } from '../src/match.ts'

const cli = resolve('src/cli.ts')
function invoke(status: number, ...args: string[]) {
  const r = spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' })
  assert.equal(r.status, status, r.stderr + r.stdout)
  return r.stdout
}
function setup() {
  const tmp = mkdtempSync(join(tmpdir(), 'anchor-history-'))
  const dir = join(tmp, 'repo')
  mkdirSync(dir)
  const env = {
    PATH: process.env.PATH,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: '/dev/null',
    HOME: tmp,
    LC_ALL: 'C',
  }
  const git = (...args: string[]) =>
    execFileSync(
      'git',
      [
        '-c',
        'user.name=Fixture',
        '-c',
        'user.email=test@example.invalid',
        '-c',
        'core.whitespace=cr-at-eol',
        '-c',
        'core.autocrlf=false',
        '-c',
        'core.hooksPath=/dev/null',
        ...args,
      ],
      { cwd: dir, env, encoding: 'utf8' },
    )
  git('init', '-q', '--template=')
  function commit(label: string) {
    git('add', '-A')
    git('commit', '-qm', label)
    return git('rev-parse', 'HEAD').trim()
  }
  return { tmp, dir, git, commit }
}

test('Git 2.23 只读比较、分支/暂存区/脏工作树保护与补丁完整往返', (t) => {
  const { tmp, dir, git, commit } = setup()
  t.after(() => rmSync(tmp, { recursive: true, force: true }))
  const patch = join(tmp, 'fix.patch')
  const file = join(dir, 'README.md')
  cpSync('examples/before', dir, { recursive: true })
  writeFileSync(join(dir, 'notes.md'), '[观测](README.md#观测步骤)\n[日志](README.md#保存记录)\n')
  symlinkSync('../outside.md', join(dir, 'out.md'))
  writeFileSync(join(tmp, 'outside.md'), '# 外部')
  const base = commit('before')
  cpSync('examples/after', dir, { recursive: true })
  const head = commit('after')
  const clean = readFileSync(file)
  writeFileSync(file, '# 这不是 HEAD')
  writeFileSync(join(dir, 'staged.txt'), 'stage')
  git('add', 'staged.txt')
  writeFileSync(join(dir, 'untracked.md'), '# 未跟踪')
  const state = () => [
    git('symbolic-ref', 'HEAD'),
    git('rev-parse', 'HEAD'),
    git('status', '--porcelain'),
    git('diff'),
    git('diff', '--cached'),
    readFileSync(join(dir, 'untracked.md'), 'utf8'),
  ]
  const dirty = state()
  const action = (mode: string, rev = head) =>
    spawnSync(process.execPath, [resolve('dist/action.cjs')], {
      encoding: 'utf8',
      cwd: dir,
      env: { PATH: process.env.PATH, INPUT_BASE: base, INPUT_HEAD: rev, 'INPUT_FAIL-ON': mode },
    })
  const info = action('never')
  assert.equal(info.status, 0, info.stderr)
  assert.equal(JSON.parse(info.stdout).changes, 5)
  assert.equal(action('changes').status, 1)
  assert.equal(action('any').status, 1)
  assert.equal(action('never', '--all').status, 2)
  t.diagnostic('packaged action: never 0, changes 1, any 1, invalid SHA 2')
  const args = [dir, '--base', base, '--head', head]
  const report = JSON.parse(invoke(1, 'diff', ...args, '--json'))
  assert.equal(report.base, base)
  assert.equal(report.head, head)
  assert.deepEqual(report.summary, { pages: 4, links: 4, problems: 2, changes: 5, patchable: 5 })
  const preview = invoke(0, 'fix', ...args, '--preview', '--output', patch)
  assert.equal(preview, readFileSync(patch, 'utf8'))
  assert.match(preview, /^--- a\/README.md/)
  assert.doesNotMatch(preview, /md-anchor-rescue/)
  assert.equal(invoke(0, 'fix', dir, '--base', 'HEAD~1', '--preview'), preview)
  invoke(2, 'fix', ...args, '--output', patch)
  invoke(2, 'fix', ...args, '--output', join(dir, 'unsafe.patch'))
  assert.equal(existsSync(join(dir, 'unsafe.patch')), false)
  assert.deepEqual(state(), dirty)
  t.diagnostic('dirty status, staged diff, unstaged diff, untracked, branch, HEAD unchanged')
  writeFileSync(file, clean)
  git('apply', '--check', patch)
  git('apply', patch)
  const page = local(dir).pages.get('README.md')!
  const changed: Change[] = report.changes
  for (const c of changed) {
    const t = c.candidates[0].target
    const entries = page.ids.get(c.old.id)!
    assert.equal(entries.length, 1)
    assert.equal(entries[0].kind, 'alias')
    assert.equal(local(dir).pages.get(t.file)?.ids.get(t.id)?.length, 1)
    if (t.file !== page.file)
      assert.ok(
        page.links.some((l) => {
          const r = resolveLink(page.file, l.href)
          return l.line === entries[0].line && r?.target === t.file && r.id === t.id
        }),
      )
  }
  invoke(0, 'check', dir)
  const fixed = commit('patched')
  invoke(0, 'diff', dir, '--base', base, '--head', fixed)
  assert.equal(invoke(0, 'fix', dir, '--base', base, '--preview'), '')
  git('apply', '--reverse', '--check', patch)
  git('apply', '--reverse', patch)
  assert.deepEqual(readFileSync(file), clean)
  t.diagnostic(
    'git apply --check, apply, 5 unique aliases, 4 valid forwards, 0 issues, empty second patch, reverse check, byte restore OK',
  )
})

test('CRLF、BOM、空格中文路径、无末尾换行与特殊标题链接可被 Git 正反应用', (t) => {
  const { tmp, dir, git, commit } = setup()
  t.after(() => rmSync(tmp, { recursive: true, force: true }))
  const file = join(dir, '子 目录', '文 档.md')
  mkdirSync(join(dir, '子 目录'))
  const a = '保存好上次操作的记录后再关闭应用程序以免内容丢失。'
  const b = '从设置中选择字体大小和亮度并按提示应用。'
  writeFileSync(file, '# 保存\r\n' + a + '\r\n# 环境\r\n' + b)
  commit('old')
  writeFileSync(file, '\uFEFF# 新保存\r\n' + a)
  const original = readFileSync(file)
  writeFileSync(join(dir, 'new #1(x).md'), '## `A[B]` & C\n' + b)
  commit('new')
  const patch = join(tmp, 'test.patch')
  const result = JSON.parse(invoke(0, 'fix', dir, '--base', 'HEAD^', '--output', patch, '--json'))
  assert.equal(result.summary.patchable, 2, JSON.stringify(result.changes))
  assert.match(
    readFileSync(patch, 'utf8'),
    /\.\.\/new%20%231%28x%29.md#abc|\.\.\/new%20%231%28x%29.md#ab--c/,
  )
  git('apply', '--check', patch)
  git('apply', patch)
  invoke(0, 'check', dir)
  const fixed = readFileSync(file, 'utf8')
  assert.ok(fixed.startsWith('\uFEFF'))
  assert.doesNotMatch(fixed, /(?<!\r)\n/)
  git('apply', '-R', patch)
  assert.deepEqual(readFileSync(file), original)
})

test('帮助、退出码、拒绝 Git 参数注入、拒绝隐式修改', () => {
  assert.match(invoke(0, '--help'), /退出码/)
  invoke(2, 'diff', '.')
  invoke(2, 'diff', '.', '--base=--help')
  invoke(2, 'fix', 'examples/after', '--before', 'examples/before')
  invoke(2, 'check', 'examples/after', '--base', 'HEAD')
  invoke(0, 'check', 'examples/after')
})
