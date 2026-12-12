/**
 * 预览的影子树：正文样式与管理界面的样式互不干扰。
 * 字体的 @font-face 在影子树里不生效，必须声明在文档上：本站三族字体由页面引入，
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

/** 在宿主上建影子树，返回正文容器（`.prose`，带 data-channel）。 */
export function proseRoot(
	host: HTMLElement,
	channel: string,
): { root: ShadowRoot; article: HTMLElement } {
	const root = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
	root.adoptedStyleSheets = shadowSheets();
	let article = root.querySelector<HTMLElement>('article.prose');
	if (!article) {
		const page = document.createElement('div');
		page.className = 'page';
		article = document.createElement('article');
		article.className = 'prose';
		page.append(article);
		root.append(page);
	}
	article.dataset.channel = channel;
	return { root, article };
}
