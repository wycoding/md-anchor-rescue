<p align="center"><a href="README.md">English</a> &nbsp;·&nbsp; <strong>简体中文</strong></p>

<h1 align="center"><img src="assets/logo.svg" width="48" height="48" align="absmiddle" alt=""> md-anchor-rescue</h1>

<p align="center"><strong>Markdown 章节搬家后，让旧书签仍能带读者找到原文。</strong></p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-105743" alt="MIT 许可证"></a>
  <a href="package.json"><img src="https://img.shields.io/badge/Node.js-24.12%2B-105743" alt="Node.js 24.12+"></a>
  <a href=".github/workflows/ci.yml"><img src="https://img.shields.io/badge/CI-workflow-526b79" alt="CI 工作流"></a>
</p>

README 还能打开，读者收藏的 `README.md#installation` 却找不到安装步骤了。你把这一节移到了另一份指南里，还改了标题。

**用 npx 直接试用。** 准备好 Node.js 24.12 以上版本和 npm，在自己的项目根目录运行下面的命令，即可检查相对链接，无需全局安装。

```sh
npx md-anchor-rescue@latest check .
```

经常使用可以[通过 npm 安装](#通过-npm-安装)。想复现下方的书签修复示例，在本仓库源码根目录运行 `npm run demo` 即可。示例自带可执行文件，无需构建，全程离线。

![在本地报告中核对 Installation 移到 Getting started 的证据，预览并下载补丁](assets/demo.gif)

## 旧书签会跳到哪里？

示例对比一本户外笔记指南的两个版本。安装步骤没有变，但文件和标题都换了。

| 改动前 | 改动后 |
| --- | --- |
| [README.md#installation](examples/bookmark/before/README.md#installation) | [docs/setup.md#getting-started](examples/bookmark/after/docs/setup.md#getting-started) |
| Installation | Getting started |

命令会为**新版 README** 打印下面这份补丁。原文件保持不变。

```diff
--- a/README.md
+++ b/README.md
@@ -1,3 +1,5 @@
 # Trail notes
 
 Read the [setup guide](docs/setup.md).
+
+<a name="installation"></a>[→ Getting started](<docs/setup.md#getting-started>)
```

应用后，GitHub 会把旧书签定位到新增的链接。读者**还要再点一次**才能打开新章节。若只在同页改名，补丁会把旧入口放在新标题上方。去向不明确的章节只列入报告，默认不生成补丁。

普通链接检查能发现现有文件中写错的链接。对比新旧版本还能找出仓内没人引用、读者却可能收藏过的旧入口。两个同名标题调换顺序后，旧链接甚至仍能打开，却可能指向另一段内容。这类情况也会提示复核。

## 通过 npm 安装

全局安装 [md-anchor-rescue](https://www.npmjs.com/package/md-anchor-rescue) 后，可以在任意目录直接调用命令。

```sh
npm install -g md-anchor-rescue
md-anchor-rescue check .
```

团队项目可以把它装为开发依赖。运行时省略 `@latest`，让 npx 使用项目已安装的版本。

```sh
npm install --save-dev md-anchor-rescue
npx md-anchor-rescue check .
```

安装或查询 `@latest` 时可能需要联网。CLI 检查本地文件和 Git 历史时全程离线。

## 选哪个命令？

以下三个命令都可以加 `--json` 获取结构化结果。

| 命令 | 读取范围 | 结果 |
| --- | --- | --- |
| `check 目录` | 当前磁盘，包括未提交的 Markdown | 断文件、断章节、重复入口等 |
| `diff 新目录 --before 旧目录` | 两个目录，也可用 `diff 仓库 --base 旧提交 --head 新提交` | 新版链接问题、旧入口变动、候选位置和依据 |
| `fix 新目录 --before 旧目录 --preview` | 与 diff 相同 | 为安全且高置信的匹配预览统一补丁 |

在至少有两次提交的 Git 仓库根目录运行以下命令，对比最近两次提交并预览修复补丁。`--head` 默认为 `HEAD`。工具只读已有 Git 对象，不切分支，也不把未提交的改动算进历史比较。

```sh
npx md-anchor-rescue@latest diff . --base HEAD~1
npx md-anchor-rescue@latest fix . --base HEAD~1 --preview
```

下面的目录示例使用本仓库自带的 CLI 和样例文件，请在源码根目录运行。

```sh
node dist/cli.mjs check examples/bookmark/after
node dist/cli.mjs diff examples/bookmark/after --before examples/bookmark/before
node dist/cli.mjs fix examples/bookmark/after --before examples/bookmark/before --preview
```

**退出码** · `0` 表示检查通过或预览、导出处理完成 · `1` 表示 check 或 diff 有发现 · `2` 表示参数或读写失败。diff 返回 1 仍会写出报告。预览为空也可能是所有建议都需要人工复核。

## 逐条审核一个项目

```sh
out=$(mktemp -d)
node dist/cli.mjs diff examples/choices/after --before examples/choices/before --report "$out/review.html"
```

用浏览器打开生成的 HTML，筛选 **Review**，切换 *Night photography* 的两个候选。页面会并排显示新旧原文、相对路径、行号和匹配依据。切换目标会撤销之前的批准。

确认目标后选 **approve**，跳过则选 **skip**。批准后，**Patch** 下载这一项的独立补丁，**Selection** 下载单条选择。把下面的文件名换成下载的选择文件路径，即可在相同的输入上复核。

```sh
node dist/cli.mjs fix examples/choices/after --before examples/choices/before --selection selection.json --preview
```

CLI 会重新生成补丁，拒绝过期选择或冲突。**Export decisions** 保存全页决策清单，供日后查阅。关闭页面前请保存。报告含原文片段和补丁上下文，分享前请检查。

## 在副本上试用补丁

用 `--output` 在两个受检目录之外新建文件。预览时标准输出只写补丁，摘要写入标准错误。没有合格建议时不会创建空文件。多份独立补丁可能有重叠，请先用与新版一致的干净副本验证。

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

[只读工作流示例](examples/anchor-review.yml) 适合受信任的基线分支已包含 [action.yml](action.yml) 和 `dist/action.cjs` 的公开仓库。把示例复制到 `.github/workflows/`。工作流检出基线提交，拉取拟合入的提交对象并核对 SHA，再从基线运行本地 Action。只需 `contents: read`，不运行拟合入版本中的脚本。

默认 `fail-on: never` 输出计数和最多 100 条发现。设为 `changes` 时，历史变动会使检查失败。设为 `any` 时，还包括新版的链接问题。输入无效始终报错。使用其他仓库已发布的 Action 时，请固定到审核过的完整提交 SHA。

## Node.js API

在应用中运行 `npm install md-anchor-rescue`，即可使用附带 TypeScript 类型声明的 ESM API。下面的示例使用本仓库的样例目录，在其他项目里运行时请换成自己的路径。

```js
import { local, check, compare, preview } from 'md-anchor-rescue/core'

const before = local('examples/bookmark/before')
const after = local('examples/bookmark/after')
const changes = compare(before, after)
console.log(check(after))
console.log(preview(after, changes))
```

用 `history(root, ref)` 读取 Git 快照。向 `preview` 传入比较时使用的原始对象。它会检查建议的修改，并原地更新不安全项的可补状态。另提供 `parsePage`、`resolveLink`、`safePath`、`filePatch` 和 `english`。调用底层补丁格式化函数前，请先验证替换文本。

## 支持范围与限制

- 读取 UTF-8 的 .md、.markdown、.mdown 和 .mkdn。支持 GitHub 风格重名后缀、中文标题、井号标题、下划线标题和常用 HTML name/id 入口。
- 相对路径区分大小写。跳过远程 URL、站点根路径、符号链接、.git 和 node_modules。其他资源只查存在性。Git 模式跳过子模块。
- 结合标题、正文、上下级结构及共同文档链接排序。重复模板、大幅改写或自定义渲染可能造成误判。旧文件删除时需要手动处理。
- 文档和匹配特征载入内存。大量章节同时迁移时比较可能较慢。Git 单批读取上限 256 MiB。

[参与开发](CONTRIBUTING.md) · [变更记录](CHANGELOG.md) · [MIT 许可证](LICENSE) · [第三方声明](THIRD_PARTY_NOTICES.md)
