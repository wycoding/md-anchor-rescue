// Machine-readable issue codes remain stable. Translate only the tool's own explanations.
const phrases: Record<string, string> = {
  '旧文件已删除，需手动决定是否恢复原路径': 'Old file removed. Decide whether to restore its path.',
  同一入口可能已指向不同内容: 'The anchor may now point to a different section',
  旧址存在重名入口: 'Duplicate old anchor',
  自定义入口缺少可独立定位的章节: 'Custom anchor with no independent section',
  多个相近候选: 'Competing candidates',
  目标入口不唯一: 'Duplicate destination',
  仅有部分证据或正文有删改: 'Partial evidence or rewritten content',
  '目标在旧版已存在且内容未改，可能是保留的副本': 'Destination was already present unchanged',
  多个旧章节竞争同一目标: 'Multiple sections compete for one target',
  '共同子标题 ': 'Shared subheadings ',
  '共同文档链接 ': 'Shared document links ',
  '共同长词 ': 'Shared terms ',
  '原子节内容覆盖 ': 'Subsection text coverage ',
  上级标题相同: 'Same parent',
  同页: 'Same page',
  '标题 ': 'Title ',
  '正文 ': 'Body ',
  '，短侧覆盖 ': ', shorter-side coverage ',
  入口冲突或版本已变: 'Anchor collision or stale snapshot',
  特殊字符或换行需人工处理: 'Unsafe characters or line endings',
  '嵌套或 HTML 标题需手动插入': 'Nested or HTML heading requires manual insertion',
  补丁重解析未通过: 'Reparsing the patch failed',
}
export function english(reason: string) {
  for (const [a, b] of Object.entries(phrases)) reason = reason.replace(a, b)
  return reason
}
