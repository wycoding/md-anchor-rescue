import { core } from './core.mjs'
import { build } from 'esbuild'
import { readFileSync, readdirSync, writeFileSync, chmodSync, copyFileSync, mkdirSync } from 'node:fs'
const config = {
  bundle: true,
  platform: 'node',
  target: 'node24',
  metafile: true,
  legalComments: 'inline',
  minify: true,
}
mkdirSync('dist', { recursive: true })
const cli = await build({
  ...config,
  format: 'esm',
  entryPoints: ['src/cli.ts'],
  outfile: 'dist/cli.mjs',
  banner: {
    js: "import {createRequire as makeRequire} from 'node:module';const require=makeRequire(import.meta.url);",
  },
})
const action = await build({
  ...config,
  format: 'cjs',
  entryPoints: ['src/action.ts'],
  outfile: 'dist/action.cjs',
})
chmodSync('dist/cli.mjs', 0o755)
copyFileSync('src/review.html', 'dist/review.html')
const packages = new Set()
for (const path of Object.keys({
  ...core.metafile.inputs,
  ...cli.metafile.inputs,
  ...action.metafile.inputs,
})) {
  if (!path.startsWith('node_modules/')) continue
  const parts = path.split('/')
  packages.add(parts.slice(0, parts.lastIndexOf('node_modules') + 2).join('/'))
}
let notices =
  '# Bundled software notices\n\nTransitive components included in the JavaScript bundles. Build and test tools are excluded.\n'
for (const dir of [...packages].sort()) {
  const { name, version, license } = JSON.parse(readFileSync(dir + '/package.json'))
  const file = readdirSync(dir).find((x) => x.toLowerCase().startsWith('license'))
  if (!file || !license) throw Error('Missing license for ' + dir)
  notices +=
    '\n## ' +
    name +
    ' ' +
    version +
    ' (' +
    license +
    ')\n\n```text\n' +
    readFileSync(dir + '/' + file, 'utf8').trim() +
    '\n```\n'
}
writeFileSync('THIRD_PARTY_NOTICES.md', notices)
