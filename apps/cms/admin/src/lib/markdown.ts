import DOMPurify from 'dompurify';
import { marked } from 'marked';

/** 编辑器里的预览；正文可能来自 Agent，渲染结果一律先净化。前台的最终排版以前台为准。 */
export function renderMarkdown(source: string): string {
	const html = marked.parse(source, { async: false, gfm: true });
	return DOMPurify.sanitize(html, { FORBID_TAGS: ['style', 'form'], FORBID_ATTR: ['style'] });
}
