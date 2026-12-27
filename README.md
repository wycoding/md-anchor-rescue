<p align="center"><strong>English</strong> &nbsp;·&nbsp; <a href="README.zh-CN.md">简体中文</a></p>

<h1 align="center"><img src="assets/logo.svg" width="48" height="48" align="absmiddle" alt=""> md-anchor-rescue</h1>

<p align="center"><strong>Keep Markdown bookmarks working when sections move.</strong></p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-105743" alt="License: MIT"></a>
  <a href="package.json"><img src="https://img.shields.io/badge/Node.js-24.12%2B-105743" alt="Node.js 24.12+"></a>
  <a href=".github/workflows/ci.yml"><img src="https://img.shields.io/badge/CI-workflow-526b79" alt="CI workflow"></a>
</p>

Your README still opens. A reader's bookmark to `README.md#installation` just stopped working because you moved the instructions into a setup guide.

**Try it with npx.** With Node.js 24.12+ and npm, run this from your project root to check relative links without a global install.

```sh
npx md-anchor-rescue@latest check .
```

[Install with npm](#install-with-npm) for regular use. To see the bookmark repair below, run `npm run demo` from the root of this repository. The bundled demo runs offline without a build.

![Review Installation moving to Getting started, open the patch and download it](assets/demo.gif)

## What happens to the old bookmark?

The demo compares two versions of a small field guide. The text stayed the same, but both the file and heading changed.

| Before | After |
| --- | --- |
| [README.md#installation](examples/bookmark/before/README.md#installation) | [docs/setup.md#getting-started](examples/bookmark/after/docs/setup.md#getting-started) |
| Installation | Getting started |

The command prints this patch for the **new** README. It leaves your files untouched.

```diff
--- a/README.md
+++ b/README.md
@@ -1,3 +1,5 @@
 # Trail notes
 
 Read the [setup guide](docs/setup.md).
+
+<a name="installation"></a>[→ Getting started](<docs/setup.md#getting-started>)
```

On GitHub, the old bookmark lands on the new link. **Readers click once more** to open the moved section. For a rename on the same page, the patch puts the old anchor above the new heading. Ambiguous matches are reported and excluded from the default patch.

A link checker can catch broken links in today's files. Comparing versions also finds vanished headings nobody links to inside the project, including bookmarks in other people's notes. Reordering two identical headings can leave the fragment valid but pointing to the wrong text. Those cases are flagged for review.

## Install with npm

Install [md-anchor-rescue](https://www.npmjs.com/package/md-anchor-rescue) globally to use the CLI from any directory.

```sh
npm install -g md-anchor-rescue
md-anchor-rescue check .
```

For a shared project, install it as a development dependency. Omit `@latest` so npx runs the project's installed version.

```sh
npm install --save-dev md-anchor-rescue
npx md-anchor-rescue check .
```

Installing or resolving `@latest` may require network access. The CLI itself checks files and Git history offline.

## Pick a command

Add `--json` to any of the three commands for structured results.

| Command | What it reads | What you get |
| --- | --- | --- |
| `check DIR` | Files on disk, including uncommitted Markdown | Broken relative links, missing fragments and duplicate anchors |
| `diff NEW --before OLD` | Two directories, or use `diff REPO --base REF --head REF` | Current link issues and historical changes, with ranked destinations and evidence |
| `fix NEW --before OLD --preview` | The same snapshots as diff | A unified diff for safe, high-confidence matches |

From a Git working-tree root with at least two commits, compare the last two revisions and preview a repair. The head defaults to `HEAD`. These commands read Git objects without switching branches or using uncommitted edits.

```sh
npx md-anchor-rescue@latest diff . --base HEAD~1
npx md-anchor-rescue@latest fix . --base HEAD~1 --preview
```

The directory examples below use this repository's bundled CLI and sample files. Run them from the source root.

```sh
node dist/cli.mjs check examples/bookmark/after
node dist/cli.mjs diff examples/bookmark/after --before examples/bookmark/before
node dist/cli.mjs fix examples/bookmark/after --before examples/bookmark/before --preview
```

**Exit codes** · `0` clean check or completed preview/export · `1` findings from check or diff · `2` invalid input or I/O failure. A diff with findings still writes its report. An empty preview can mean all matches require review.

## Review a single project

```sh
out=$(mktemp -d)
node dist/cli.mjs diff examples/choices/after --before examples/choices/before --report "$out/review.html"
```

Open the HTML file locally. Filter to **Review** and try both destinations for *Night photography*. The report shows old and new excerpts, relative paths, line numbers and the evidence behind the ranking. Changing the destination clears the previous approval.

Choose **approve** or **skip**. After approval, **Patch** downloads one independent diff. **Selection** saves a choice you can recheck against the same inputs. Substitute the downloaded filename below.

```sh
node dist/cli.mjs fix examples/choices/after --before examples/choices/before --selection selection.json --preview
```

The CLI regenerates the patch and rejects stale choices or conflicts. **Export decisions** saves the whole review list for reference. Save before closing the page. Reports contain document excerpts and patch context.

## Apply with care

Use `--output` to create a new file outside both input trees. A preview writes patch text to stdout and a summary to stderr. No eligible changes means no patch file. Review the result in a clean copy matching the new snapshot. Independent patches can overlap.

```sh
out=$(mktemp -d)
cp -R examples/bookmark/after "$out/copy"
node dist/cli.mjs fix "$out/copy" --before examples/bookmark/before --output "$out/fix.patch"
git -C "$out/copy" apply --check "$out/fix.patch"
git -C "$out/copy" apply "$out/fix.patch"
node dist/cli.mjs diff "$out/copy" --before examples/bookmark/before
git -C "$out/copy" apply --reverse --check "$out/fix.patch"
git -C "$out/copy" apply --reverse "$out/fix.patch"
```

## GitHub Action

The [read-only workflow](examples/anchor-review.yml) is for a public repository that already has [action.yml](action.yml) and `dist/action.cjs` on its trusted base branch. Copy the workflow into `.github/workflows/`. It checks out the base SHA, fetches the proposed commit as Git data, verifies the SHA and runs the local action from the base tree. It needs only `contents: read` and does not run scripts from the proposed changes.

The default `fail-on: never` reports counts and up to 100 findings. Use `changes` to fail on historical findings or `any` to include current link problems. Invalid input fails in every mode. When using a published action from another repository, pin it to the full commit SHA you reviewed.

## Node.js API

Run `npm install md-anchor-rescue` to use the ESM API in your application. It includes TypeScript declarations. This example uses the sample directories in this repository. Replace them with your own paths when running it elsewhere.

```js
import { local, check, compare, preview } from 'md-anchor-rescue/core'

const before = local('examples/bookmark/before')
const after = local('examples/bookmark/after')
const changes = compare(before, after)
console.log(check(after))
console.log(preview(after, changes))
```

Use `history(root, ref)` for Git snapshots. Pass the original objects to `preview`, which validates the proposed edits and downgrades unsafe changes in place. Other exports include `parsePage`, `resolveLink`, `safePath`, `filePatch` and `english`. The low-level formatter expects validated replacement text.

## Scope and limits

- UTF-8 Markdown files with .md, .markdown, .mdown or .mkdn extensions. GitHub-style duplicate suffixes, Chinese headings, ATX and Setext headings, and common HTML name/id anchors are supported.
- Relative lookup is case-sensitive. Remote and site-root URLs, symlinks, .git and node_modules are skipped. Other assets are checked for existence only. Git mode skips submodules.
- Matching uses title, text, parent and child headings, and shared document links. Scores rank candidates. Repeated templates, major rewrites and custom renderers can mislead the matcher. Deleted files need manual handling.
- Documents and matching features are held in memory. Large reorganizations can be slow. Git batches are limited to 256 MiB.

[Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md) · [MIT license](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.md)
