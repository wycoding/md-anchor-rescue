import test from 'node:test'
import assert from 'node:assert/strict'
import { parsePage } from '../src/markdown.ts'
import { compare } from '../src/match.ts'
import { preview } from '../src/patch.ts'
import { check } from '../src/links.ts'

function snap(files: Record<string, string>) {
  return {
    pages: new Map(Object.entries(files).map(([f, text]) => [f, parsePage(f, text)])),
    files: new Set(Object.keys(files)),
    dirs: new Set(['.']),
  }
}
const body = '在设备面板里按住复位开关五秒钟，等待绿色信号灯常亮。'
const other = '切换到历史数据页面，按月份导出报表并附上签收记录。'
const base = snap({ 'a.md': '# 原文\n' + body })
function run(files: Record<string, string>, before = base) {
  const head = snap(files)
  const changes = compare(before, head)
  return { changes, patch: preview(head, changes), issues: check(head) }
}

test('无人引用的旧入口也参与比较；已存在自定义入口不补第二次', () => {
  assert.equal(run({ 'a.md': '# 新文\n' + body }).changes[0].confidence, 'high')
  for (const attr of ['id', 'name']) {
    const r = run({ 'a.md': `<a ${attr}="原文"></a>\n\n# 新文\n${body}` })
    assert.deepEqual(r.changes, [])
    assert.equal(r.patch, '')
  }
  const deleted = run({ 'a.md': '# 新文' }, snap({ 'a.md': '<a name="legacy"></a>' }))
  assert.equal(deleted.changes[0].old.kind, 'alias')
  assert.equal(deleted.patch, '')
})

test('重名章节交换位置，即使两个链接仍有效也双向提示误跳', () => {
  const text = (a: string, b: string) => `# 安装\n${a}\n# 安装\n${b}\n`
  const r = run({ 'a.md': text(other, body) }, snap({ 'a.md': text(body, other) }))
  assert.deepEqual(
    r.changes.map((c) => [c.old.id, c.issue, c.candidates[0].target.id]),
    [
      ['安装', 'suspicious', '安装-1'],
      ['安装-1', 'suspicious', '安装'],
    ],
  )
  assert.equal(r.patch, '')
})

test('同名不同内容不胜过异名同文；同名孤证、部分删节、无解均不出补丁', () => {
  const r = run({ 'a.md': '# 首页', 'b.md': '# 原文\n' + other, 'c.md': '# 使用说明\n' + body })
  assert.equal(r.changes[0].candidates[0].target.file, 'c.md')
  assert.equal(r.changes[0].confidence, 'high')
  assert.equal(run({ 'a.md': '# 首页', 'b.md': '# 原文\n' + other }).changes[0].confidence, 'review')
  assert.equal(run({ 'a.md': '# 新文\n' + body.slice(0, 16) }).patch, '')
  assert.equal(run({ 'a.md': '# 首页\n' + other }).changes[0].confidence, 'unmatched')
})

test('同文副本、旧址碰撞、目标碰撞、多个旧章节争同一目标、旧页删除均拒绝修正', () => {
  const after = '# 新文\n' + body
  for (const r of [
    run({ 'a.md': after, 'b.md': after }),
    run({ 'a.md': '<a id="原文"></a>\n\n# 原文\n' + body }),
    run({ 'a.md': '<a name="新文"></a>\n\n' + after }),
    run({ 'a.md': after }, snap({ 'a.md': '# 甲\n' + body + '\n# 乙\n' + body })),
    run({ 'b.md': after }),
  ]) {
    assert.ok(r.changes.length)
    assert.ok(r.changes.every((x) => x.confidence === 'review'))
    assert.equal(r.patch, '')
  }
  assert.equal(run({ 'b.md': after }).changes[0].issue, 'deleted-file')
  assert.equal(run({ 'a.md': '<a id="原文"></a>\n\n# 原文' }).issues[0].issue, 'duplicate-anchor')
})

test('短父标题由子标题集合区分，截短和不完整结构需复查', () => {
  const chapter = '# 流程\n## 拆箱\n## 装机\n## 校准\n'
  const before = snap({ 'a.md': chapter })
  const r = run(
    { 'a.md': '# 首页', 'b.md': chapter.replace('流程', '指南'), 'c.md': '# 流程\n## 退货' },
    before,
  )
  const c = r.changes[0]
  assert.equal(c.candidates[0].target.file, 'b.md')
  assert.equal(c.confidence, 'high')
  assert.match(c.candidates[0].reasons.join(), /子标题/)
  assert.equal(run({ 'a.md': '# 首页', 'b.md': chapter.split('## 校准')[0] }, before).patch, '')
})

test('补丁插入会被未闭合代码块吞掉时拒绝输出', () => {
  const r = run({ 'a.md': '# 首页\n\n```', 'b.md': '# 新文\n' + body })
  assert.equal(r.patch, '')
  assert.match(r.changes[0].notes.join(), /重解析/)
})

test('旧版已有完整副本时不能把删除误认成迁移', () => {
  const copy = '# 注意\n' + body
  const r = run({ 'a.md': '# 首页', 'b.md': copy }, snap({ 'a.md': '# 原文\n' + body, 'b.md': copy }))
  assert.equal(r.changes[0].confidence, 'review')
  assert.equal(r.patch, '')
})
