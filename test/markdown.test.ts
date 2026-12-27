import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parsePage } from '../src/markdown.ts'
import { check } from '../src/links.ts'
import { local } from '../src/snapshot.ts'

test('中文、代码、转义、标点、行内标签、Setext、重复与后缀碰撞', () => {
  const page = parsePage(
    'A.md',
    [
      '# 安装 `npm run`：**开始**！',
      '# 重名',
      '重名',
      '----',
      '# 重名-1',
      '# 重名',
      '### [Foo](https://example.com) &amp; Bar \\* <b>OK</b> ###',
      '<h2 align="left">HTML <em>Section</em></h2>',
    ].join('\n'),
  )
  assert.deepEqual(
    [...page.ids.keys()],
    ['安装-npm-run开始', '重名', '重名-1', '重名-1-1', '重名-2', 'foo--bar--ok', 'html-section'],
  )
  assert.equal(page.ids.get('重名-1')![0].line, 3)
})

test('排除围栏、缩进代码、行内代码、注释、前置元数据和 pre；识别原有属性', () => {
  const page = parsePage(
    'A.md',
    [
      '---',
      '# YAML',
      '---',
      '~~~md',
      '# 冒牌',
      '<a id="fake">',
      '[无效](x.md)',
      '~~~',
      '',
      '    # 缩进',
      '',
      '`<a name="no"></a>`',
      '<!--',
      '# 注释',
      '-->',
      '',
      '<pre><a name="nope"></a></pre>',
      '',
      '<a NAME=old id="old"></a>',
      '<span id="a&amp;b">visible</span>',
      '',
      '## 真标题',
    ].join('\n'),
  )
  assert.deepEqual([...page.ids.keys()], ['old', 'a&b', '真标题'])
  assert.equal(page.ids.get('old')!.length, 1)
  assert.equal(page.links.length, 0)
})

test('按相对路径、编码、引用定义、图片、HTML 和目录 README 查找，不越界或追随链接', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'anchors-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const dir = join(root, 'tree')
  mkdirSync(join(dir, 'docs'), { recursive: true })
  writeFileSync(join(root, 'outside.md'), '# 外部')
  symlinkSync(join(root, 'outside.md'), join(dir, 'leak.md'))
  symlinkSync(root, join(dir, 'loop'))
  writeFileSync(join(dir, 'docs', '中 文(2).md'), '# 标题\n\n<a name="Legacy"></a>')
  writeFileSync(join(dir, 'docs', 'README.md'), '# 首页\n\n[back](../README.md#home)')
  writeFileSync(
    join(dir, 'README.md'),
    [
      '# Home',
      '[x](docs/中%20文\\(2\\).md?x=1#%E6%A0%87%E9%A2%98)',
      '[alias][r]',
      '[dir](docs/#首页)',
      '[外链](https://invalid.example/none.md)',
      '[跨界](%2E%2E/outside.md)',
      '[坏](#失踪)',
      '![图片](gone.png)',
      '<a href="leak.md">link</a>',
      '[环](loop/outside.md)',
      '[异常](#%FF)',
      '',
      '[r]: <docs/中 文(2).md#Legacy>',
    ].join('\n'),
  )
  const snapshot = local(dir)
  assert.equal(snapshot.pages.size, 3)
  assert.deepEqual(
    check(snapshot).map((i) => [i.line, i.issue]),
    [
      [6, 'outside-root'],
      [7, 'broken-anchor'],
      [8, 'broken-file'],
      [9, 'broken-file'],
      [10, 'broken-file'],
      [11, 'invalid-url'],
    ],
  )
})

test('GitHub table links use the actual row line number', () => {
  const page = parsePage(
    'table.md',
    '# Index\n\n|Name|Source|\n|---|---|\n|one|[first](#first)|\n|two|[other](#second)|',
  )
  assert.deepEqual(
    page.links.map((x) => x.line),
    [5, 6],
  )
})
