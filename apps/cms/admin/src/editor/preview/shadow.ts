/**
 * 预览的影子树：正文样式与管理界面的样式互不干扰。
 * 字体的 @font-face 在影子树里不生效，必须声明在文档上：本站字体由页面引入，
 * KaTeX 的字体在这里从它的样式表里挑出来挂到文档上，只挂一次。
 */
import prose from '@bakablog/design/prose.css?inline';
import tokens from '@bakablog/design/tokens.css?inline';
import katex from 'katex/dist/katex.min.css?inline';
import chrome from './chrome.css?inline';

let sheets: CSSStyleSheet[] | null = null;

function sheet(text: string) {
	const s = new CSSStyleSheet();
	s.replaceSync(text);
	return s;
}

function shadowSheets() {
	if (sheets) return sheets;
	const katexSheet = sheet(katex);
	const faces = [...katexSheet.cssRules].filter((rule) => rule instanceof CSSFontFaceRule);
	const documentFaces = new CSSStyleSheet();
	for (const rule of faces) documentFaces.insertRule(rule.cssText, documentFaces.cssRules.length);
	document.adoptedStyleSheets = [...document.adoptedStyleSheets, documentFaces];
	sheets = [sheet(tokens), katexSheet, sheet(prose), sheet(chrome)];
	return sheets;
}

/** 在宿主上建影子树，返回正文容器。`fragment` 是可视编辑里的一小块，外面不留版心。 */
export function proseRoot(host: HTMLElement, layout: 'page' | 'fragment') {
	const root = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
	root.adoptedStyleSheets = shadowSheets();
	let article = root.querySelector<HTMLElement>('article.prose');
	if (!article) {
		const frame = document.createElement('div');
		frame.className = layout;
		article = document.createElement('article');
		article.className = 'prose';
		frame.append(article);
		root.append(frame);
	}
	return { root, article };
}
