import { commonmarkLanguage } from '@codemirror/lang-markdown';
import { Language, LanguageSupport } from '@codemirror/language';
import type { MarkdownParser } from '@lezer/markdown';
import { GFM } from '@lezer/markdown';
import { gardenSyntax } from './syntax.ts';

/**
 * 编辑器用的 Markdown 语言：CommonMark + GFM + 本站写法。
 *
 * 不用 lang-markdown 的 markdown()：它会静态带上 lang-html（连同 CSS、JavaScript 的解析器），
 * 只为了给正文里的 HTML 标签上色，打包后多出将近两百 KB；本站正文也不靠手写 HTML。
 * 也不用 markdownLanguage，它还认上下标与表情，渲染器并不支持。
 * 沿用 commonmarkLanguage 的语言数据，lang-markdown 里续写列表这类命令才认得这是 Markdown。
 */
const gardenLanguage = new Language(
	commonmarkLanguage.data,
	(commonmarkLanguage.parser as MarkdownParser).configure([GFM, gardenSyntax]),
	[],
	'markdown',
);

export function gardenMarkdown() {
	return new LanguageSupport(gardenLanguage);
}
