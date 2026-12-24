import { createHyphenator } from '@bakablog/typeset';

/**
 * 交给引擎排的块：正文段落、列表项，以及摘要、留言这些成段的文字（.ui-text）。标题、图注与
 * 大字引文由浏览器均衡折行，代码、表格与逐行排的诗保持原样。
 */
const selector = [
	'.prose p:not(.md-pull p, .md-poem p)',
	'.prose li:not(:has(> :is(p, ul, ol)))',
	'.ui-text',
].join(',');

let started = false;

/**
 * 等正文字体到齐再接管，之前是浏览器的原生排版。页面上还没有要排的段落就先不载入引擎；
 * 接管以后，后来加进来的段落由它自己看着。
 */
export async function startTypeset() {
	if (started || !document.querySelector(selector)) return;
	started = true;
	const [{ createTypesetter }] = await Promise.all([
		import('@bakablog/typeset/dom'),
		document.fonts.ready,
	]);
	const words = [...document.querySelectorAll<HTMLElement>('[data-hyphens]')];
	createTypesetter({
		atoms: '.md-math-inline',
		hyphenate: createHyphenator({
			patterns: '',
			exceptions: words.map(({ dataset }) => dataset.hyphens).join(' '),
		}),
	}).watch(document.body, selector);
}
