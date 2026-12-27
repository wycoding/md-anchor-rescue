# Development

Use Node.js 24.12+ and Git. The source tree includes portable bundles. To rebuild from the lockfile, run the following from the project root.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
node dist/cli.mjs check .
npm run demo
```

The test command rebuilds the CLI, ESM library, declarations, review template, action and software notices, checks TypeScript and runs tests in temporary directories. Run `npm run build:core` to build just the library and its types.

For a browser test, set `BROWSER_EXECUTABLE` to an installed Chromium executable or use Playwright's matching local cache, then run `npm run test:browser`. The test covers both desktop and narrow layouts. It downloads no browser software.

## Changes to matching or output

Use synthetic Markdown fixtures. Include a failing case, an ambiguous case and a check that an existing alias remains unique. Exercise both forward and reverse Git application in an isolated copy. Confirm that newly generated HTML treats document content as text and makes no network requests.

Keep the bundled outputs and third-party notices consistent with the source. Do not include actual user documents, generated patch files, local reports or credentials in changes.
