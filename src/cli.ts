#!/usr/bin/env node
import { english } from './language.ts'
import { parseArgs } from 'node:util'
import { readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { dirname, relative, resolve, sep } from 'node:path'
import { local, history } from './snapshot.ts'
import { report } from './report.ts'
import { buildRows, selected } from './review.ts'
import { check } from './links.ts'
import { compare, type Change } from './match.ts'
import { preview } from './patch.ts'
import type { Address } from './markdown.ts'

const version = (
  JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string }
).version
const help = `md-anchor-rescue v${version} · Offline Markdown checks and anchor recovery

  --version
  check [directory] [--json]
  diff [repo] --base REF [--head HEAD] [--report OUT.html]
  diff NEW --before OLD [--report OUT.html]
  fix NEW --before OLD --preview [--selection FILE.json] [--output OUT.patch]
  fix REPO --base REF [--head HEAD] --output OUT.patch

Reports and patches are new files outside both input trees. No document is edited.
Exit 0: clean or preview completed, 1: findings, 2: invalid arguments or I/O failure.

  md-anchor-rescue check [目录] [--json]
  md-anchor-rescue diff [仓库] --base 提交 [--head HEAD] [--json]
  md-anchor-rescue diff 新目录 --before 旧目录 [--json]
  md-anchor-rescue fix  仓库 --base 提交 [--head HEAD] --preview
  md-anchor-rescue fix  新目录 --before 旧目录 --output 补丁路径

默认路径为当前目录。diff 与 fix 均支持 Git 或两个目录。
fix 必须指定 --preview 或 --output，可组合并加 --json。
--preview 将 unified diff 写到标准输出。--output 只在检查目录外新建文件。
默认仅为唯一高置信目标生成建议，不修改文档。跨页需读者再点一次。
退出码 0 检查通过或成功预览，1 检查发现问题，2 参数或读取、写出失败。`

const address = (a: Address) => `${a.file}#${a.id} (L${a.line})`
function describe(c: Change) {
  const lines = [`[${c.confidence} / ${c.issue}] ${address(c.old)}  ${c.notes.map(english).join(' · ')}`]
  for (const { target, reasons } of c.candidates.slice(0, c.confidence === 'high' ? 1 : 3)) {
    lines.push(`  → ${address(target)}  ${reasons.map(english).join(' · ')}`)
  }
  return lines.join('\n')
}
const safe = (s: string) =>
  s.replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, '�')
const inside = (root: string, file: string) => {
  const rel = relative(realpathSync(root), file)
  return rel !== '..' && !rel.startsWith('..' + sep)
}
function main() {
  const { positionals, values: v } = parseArgs({
    allowPositionals: true,
    options: {
      version: { type: 'boolean', short: 'v' },
      help: { type: 'boolean', short: 'h' },
      json: { type: 'boolean' },
      base: { type: 'string' },
      head: { type: 'string' },
      before: { type: 'string' },
      preview: { type: 'boolean' },
      output: { type: 'string' },
      report: { type: 'string' },
      selection: { type: 'string' },
    },
  })
  const [command, dir = '.'] = positionals
  if (v.version) {
    console.log(v.json ? JSON.stringify({ version }) : version)
    return
  }
  if (v.help || !process.argv.slice(2).length || command === 'help') {
    console.log(help)
    return
  }
  if (Object.values(v).includes('')) throw Error('Empty argument')
  const save = (path: string, data: string) => writeFileSync(path, data, { flag: 'wx', mode: 0o600 })
  const fixing = command === 'fix'
  if ((v.selection && !fixing) || (v.report && command !== 'diff'))
    throw Error('Invalid options for this command')
  if (
    !['check', 'diff', 'fix'].includes(command) ||
    positionals.length > 2 ||
    fixing !== Boolean(v.preview || v.output !== undefined) ||
    !dir ||
    (command === 'check'
      ? !!(v.base !== undefined || v.head !== undefined || v.before !== undefined)
      : v.before !== undefined
        ? v.base !== undefined || v.head !== undefined
        : !v.base)
  )
    throw Error('Invalid command or options. See --help.')
  const root = resolve(dir)
  const base = v.before ? local(resolve(v.before)) : v.base ? history(root, v.base) : undefined
  const head = v.base ? history(root, v.head ?? 'HEAD') : local(root)
  const issues = check(head)
  const changes = base ? compare(base, head) : []
  let patch = preview(head, changes)
  const rows = base && (v.report || v.selection) ? buildRows(base, head, changes) : []
  if (v.selection) patch = selected(rows, v.selection).patch
  const writeOutside = (file: string, data: string) => {
    const parent = realpathSync(dirname(resolve(file)))
    if (inside(root, parent) || (v.before && inside(v.before, parent)))
      throw Error('Export outside both input trees')
    save(file, data)
  }
  if (v.report) writeOutside(v.report, report(rows, issues, base?.revision, head.revision))
  const summary = {
    pages: head.pages.size,
    links: [...head.pages.values()].reduce((n, p) => n + p.links.length, 0),
    problems: issues.length,
    changes: changes.length,
    patchable: changes.filter((c) => c.patchable).length,
  }
  let exported = false
  if (v.output && patch) {
    writeOutside(v.output, patch)
    exported = true
  }
  const status = `Pages ${summary.pages} · link or anchor issues ${issues.length} · history findings ${changes.length} · eligible ${summary.patchable}`
  if (v.json)
    console.log(
      JSON.stringify(
        {
          summary,
          base: base?.revision,
          head: head.revision,
          issues,
          changes,
          patch: v.preview ? patch : undefined,
          exported: v.output ? exported : undefined,
        },
        null,
        2,
      ),
    )
  else if (fixing) {
    if (v.preview) {
      if (process.stdout.isTTY && /[\u001b\u009b]/.test(patch))
        throw Error('上下文含控制字符，请用 --json 查看')
      process.stdout.write(patch)
    }
    console.error(status + (exported ? ' · exported' : patch ? '' : ' · no patch'))
    console.error('Cross-page links require another click. Use diff to review all findings.')
    for (const c of changes.filter((c) => c.issue === 'deleted-file')) console.error(safe(describe(c)))
  } else {
    for (const x of issues) console.log(safe(`[${x.issue}] ${x.file}:${x.line} → ${x.href}`))
    for (const c of changes) console.log(safe(describe(c)))
    console.log(status)
  }
  if (!fixing && (issues.length || changes.length)) process.exitCode = 1
}
try {
  main()
} catch (error) {
  const message = error instanceof Error ? error.message : String(error)
  if (process.argv.includes('--json')) console.log(JSON.stringify({ error: message }))
  else console.error('Error: ' + safe(message))
  process.exitCode = 2
}
