import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import type { Row } from './review.ts'
import type { Problem } from './links.ts'

export function report(rows: Row[], issues: Problem[] = [], base?: string, head?: string) {
  const template = readFileSync(new URL('./review.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n')
  const data = JSON.stringify({ rows, issues, base, head }).replace(
    /[<>&\u2028\u2029]/g,
    (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'),
  )
  const script = template.match(/<script>([\s\S]*?)<\/script>/)?.[1]
  if (!script) throw Error('Missing report renderer')
  const hash = createHash('sha256').update(script).digest('base64')
  return template.replace('SCRIPT_HASH', hash).replace('REPORT_DATA', () => data)
}
