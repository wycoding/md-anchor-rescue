import { build } from 'esbuild'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
export const core = await build({
  entryPoints: ['src/core.ts'],
  outfile: 'dist/core.mjs',
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  minify: true,
  legalComments: 'inline',
  metafile: true,
  banner: {
    js: "import {createRequire as makeRequire} from 'node:module';const require=makeRequire(import.meta.url);",
  },
})
execFileSync(
  process.execPath,
  [
    require.resolve('typescript/bin/tsc'),
    '--target',
    'ES2023',
    '--module',
    'NodeNext',
    '--declaration',
    '--emitDeclarationOnly',
    '--strict',
    '--skipLibCheck',
    '--allowImportingTsExtensions',
    '--outDir',
    'dist/types',
    'src/core.ts',
  ],
  { stdio: 'inherit' },
)
// NodeNext declaration imports use .js specifiers so consumers need no .ts extension flags.
for (const file of readdirSync('dist/types').filter((name) => name.endsWith('.d.ts'))) {
  const path = 'dist/types/' + file
  writeFileSync(path, readFileSync(path, 'utf8').replace(/\.ts(['"])/g, '.js$1'))
}
