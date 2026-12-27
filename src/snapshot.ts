import { execFileSync } from 'node:child_process'
import { lstatSync, readdirSync, readFileSync, realpathSync } from 'node:fs'
import { join, posix } from 'node:path'
import { parsePage, type Page } from './markdown.ts'

export interface Snapshot {
  revision?: string
  files: Set<string>
  dirs: Set<string>
  pages: Map<string, Page>
}
const markdown = /\.(?:md|markdown|mdown|mkdn)$/i
const skip = (name: string) => /^(?:\.git|node_modules)$/i.test(name)
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })

function snapshot(): Snapshot {
  return { files: new Set(), dirs: new Set(['.']), pages: new Map() }
}
function add(s: Snapshot, file: string, raw: Buffer) {
  if (raw.includes(0)) throw Error(`Markdown 含 NUL 字节：${file}`)
  s.pages.set(file, parsePage(file, decoder.decode(raw)))
}

export function local(root: string) {
  const s = snapshot()
  if (!lstatSync(root).isDirectory()) throw Error('需要真实目录')
  function walk(dir: string) {
    for (const entry of readdirSync(join(root, dir), { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name, 'en'),
    )) {
      if (skip(entry.name)) continue
      const file = posix.join(dir, entry.name)
      if (entry.isDirectory()) {
        s.dirs.add(file)
        walk(file)
      } else if (entry.isFile()) {
        s.files.add(file)
        if (markdown.test(file)) add(s, file, readFileSync(join(root, file)))
      }
    }
  }
  walk('.')
  return s
}

export function history(root: string, rev: string) {
  // No shell, checkout, smudge filters, textconv, hooks or implicit network fetches.
  if (!rev || /^-|[\s:\0]/u.test(rev) || rev.includes('..')) throw Error('需要单个 Git 提交、分支或标签')
  const cwd = realpathSync(root)
  const env = {
    PATH: process.env.PATH,
    LC_ALL: 'C',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_NO_LAZY_FETCH: '1',
    GIT_ALLOW_PROTOCOL: '',
    GIT_OPTIONAL_LOCKS: '0',
    GIT_NO_REPLACE_OBJECTS: '1',
  }
  function git(args: string[], input?: string) {
    return execFileSync(
      'git',
      ['-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null', ...args],
      { cwd, env, input, maxBuffer: 256 * 1024 * 1024, stdio: ['pipe', 'pipe', 'pipe'] },
    )
  }
  if (
    git(['rev-parse', '--show-prefix']).toString().trim() ||
    git(['rev-parse', '--is-inside-work-tree']).toString().trim() !== 'true'
  )
    throw Error('请指定 Git 工作树根目录')
  const s = snapshot()
  s.revision = git(['rev-parse', '--verify', rev + '^{commit}'])
    .toString()
    .trim()
  if (!/^[0-9a-f]{40,64}$/.test(s.revision)) throw Error('无法确定唯一提交')
  const blobs: [string, string][] = []
  for (const row of decoder.decode(git(['ls-tree', '-rz', s.revision])).split('\0')) {
    if (!row) continue
    const tab = row.indexOf('\t')
    const [mode, , hash] = row.slice(0, tab).split(' ')
    const file = row.slice(tab + 1)
    if (!/^100(?:644|755)$/.test(mode) || file.split('/').some(skip)) continue
    if (file.startsWith('/') || posix.normalize(file) !== file || file.startsWith('../'))
      throw Error('不安全的 Git 路径')
    s.files.add(file)
    for (let dir = posix.dirname(file); !s.dirs.has(dir); dir = posix.dirname(dir)) s.dirs.add(dir)
    if (markdown.test(file)) blobs.push([file, hash])
  }
  for (let i = 0; i < blobs.length; i += 100) {
    const batch = blobs.slice(i, i + 100)
    const data = git(['cat-file', '--batch'], batch.map(([, hash]) => hash + '\n').join(''))
    let start = 0
    for (const [file, hash] of batch) {
      const end = data.indexOf(10, start)
      const [id, type, n] = data.toString('ascii', start, end).split(' ')
      if (id !== hash || type !== 'blob' || !(Number(n) >= 0) || data[end + 1 + Number(n)] !== 10)
        throw Error(`无法离线读取：${file}`)
      add(s, file, data.subarray(end + 1, end + 1 + Number(n)))
      start = end + 2 + Number(n)
    }
  }
  return s
}
