import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { spawnSync, execFileSync } from 'node:child_process'

const tmp = mkdtempSync(join(tmpdir(), 'anchor-browser-'))
const base = join(tmp, 'base'),
  head = join(tmp, 'head'),
  html = join(tmp, 'review.html')
mkdirSync(base)
mkdirSync(head)
const hostile = '</script><img src="https://example.invalid/x">'
writeFileSync(
  join(base, 'README.md'),
  '# Deployment guide\n\n' +
    hostile +
    '\n\nA collection of old instructions for installing components.\n',
)
writeFileSync(join(head, 'README.md'), '# Deployment\n\nSteps have been simplified.\n')
const run = (...args) => spawnSync(process.execPath, ['dist/cli.mjs', ...args], { encoding: 'utf8' })
assert.equal(run('diff', head, '--before', base, '--report', html).status, 1)
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.BROWSER_EXECUTABLE || undefined,
})
try {
  const page = await browser.newPage({ acceptDownloads: true })
  const errors = [],
    requests = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (!r.url().startsWith('file:')) requests.push(r.url())
  })
  await page.goto(pathToFileURL(html).href)
  await page.locator('article').first().waitFor()
  assert.equal(await page.locator('script:not([type])').count(), 1)
  assert.equal(await page.locator('img').count(), 0)
  await page.locator('#search').fill('absent')
  assert.equal(await page.locator('article').count(), 0)
  await page.locator('#search').fill('deployment')
  await page.locator('#confidence').selectOption('review')
  assert.equal(await page.locator('article').count(), 1)
  await page.locator('article summary').click()
  assert.ok(await page.locator('.patch').isVisible())
  const btn = (name) => page.getByRole('button', { name, exact: true })
  assert.equal(await btn('Patch').isDisabled(), true)
  await page.locator('.actions select').selectOption('approve')
  await page.locator('#state').selectOption('approve')
  const download = async (name) => {
    const [d] = await Promise.all([page.waitForEvent('download'), btn(name).click()])
    const path = join(tmp, d.suggestedFilename())
    await d.saveAs(path)
    return path
  }
  const selection = await download('Selection')
  const patch = await download('Patch')
  assert.equal(JSON.parse(readFileSync(await download('Export decisions')))[0].decision, 'approve')
  assert.equal(
    run('fix', head, '--before', base, '--preview', '--selection', selection).stdout,
    readFileSync(patch, 'utf8'),
  )
  const git = (...args) => execFileSync('git', ['apply', ...args, patch], { cwd: head })
  git('--check')
  git()
  assert.equal(run('diff', head, '--before', base).status, 0)
  assert.equal(run('fix', head, '--before', base, '--preview', '--selection', selection).status, 2)
  git('-R', '--check')
  git('-R')
  assert.equal(
    readFileSync(join(head, 'README.md'), 'utf8'),
    '# Deployment\n\nSteps have been simplified.\n',
  )
  const options = join(tmp, 'options.html')
  const compare = ['examples/choices/after', '--before', 'examples/choices/before']
  assert.equal(run('diff', ...compare, '--report', options).status, 1)
  await page.goto(pathToFileURL(options).href)
  await page.locator('#confidence').selectOption('unmatched')
  assert.equal(await page.locator('.actions option[value=approve]').isDisabled(), true)
  await page.locator('.actions select').selectOption('skip')
  await page.locator('#confidence').selectOption('review')
  await page.locator('.actions select').selectOption('approve')
  await page.locator('label select').selectOption('1')
  assert.equal(await btn('Selection').isDisabled(), true)
  await page.locator('.actions select').selectOption('approve')
  const alternate = await download('Selection')
  const alternatePatch = readFileSync(await download('Patch'), 'utf8')
  assert.match(alternatePatch, /field.md#night-photography-setup/)
  assert.equal(run('fix', ...compare, '--selection', alternate, '--preview').stdout, alternatePatch)
  for (const width of [1260, 375]) {
    await page.setViewportSize({ width, height: 830 })
    if (width === 375) await page.locator('article summary').click()
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    if (process.env.SCREEN_DIR)
      await page.screenshot({
        path: resolve(process.env.SCREEN_DIR, 'review-' + width + '.png'),
        fullPage: true,
      })
  }
  assert.deepEqual(errors, [])
  assert.deepEqual(requests, [])
  console.log(
    'Chromium ' +
      browser.version() +
      ': search, review, exports, CLI revalidation, apply, stale rejection, reverse, 1260/375 px, no remote requests OK',
  )
} finally {
  await browser.close()
  rmSync(tmp, { recursive: true, force: true })
}
