import type { FontTable } from '@bakablog/typeset/font';

/**
 * 交给引擎排的块：正文段落、列表项、引文、图注，以及题头的标题（均衡模式）。
 * 边注的段落是行内的（注号与正文接排），代码块的块头只有语言名，都不交给引擎。
 */
const selector = [
	'.ui-head-title',
	'.ui-prose > p',
	'.ui-prose li > p',
	'.ui-prose li:not(:has(> p, > ul, > ol))',
	'.ui-prose blockquote p',
	'.ui-prose figcaption:not(.md-code-head)',
].join(',');

/** 字体管线按字宽组出表，这里换成页面上的字体族名；某一组这页没用到字就不交给引擎。 */
const families: Record<string, string[]> = {
	serif: ['Baka Serif'],
	kai: ['Baka Kai'],
	mono: ['Baka Mono'],
};

async function loadFonts() {
	const meta = document.querySelector<HTMLMetaElement>('meta[name="font-tables"]');
	if (!meta) return {};
	const response = await fetch(meta.content);
	if (!response.ok) throw new Error(`字宽表加载失败：HTTP ${response.status}`);
	const tables: Record<string, FontTable> = await response.json();
	const fonts: Record<string, FontTable> = {};
	for (const [group, table] of Object.entries(tables)) {
		if (!table.advances.length) continue;
		for (const family of families[group] ?? []) fonts[family] = table;
	}
	return fonts;
}

/**
 * 启动排版引擎。不支持的环境由引擎自己退回原生排版；返回的 restart 在读者换字体、字号后重排全部段落。
 */
export async function startTypeset(root: HTMLElement) {
	const { createTypesetter } = await import('@bakablog/typeset/dom');
	const fonts = await loadFonts();
	const tokens = getComputedStyle(document.documentElement);
	const engine = await createTypesetter({
		fonts,
		probeWeights: {
			'Baka Serif': Number(tokens.getPropertyValue('--w-serif')) || 400,
			'Baka Kai': Number(tokens.getPropertyValue('--w-kai')) || 400,
		},
	});
	const prose = root.querySelector<HTMLElement>('.ui-prose');
	if (!engine.supported || !prose) return { supported: false, restart() {} };
	prose.dataset.typeset = '';
	let stop = engine.watch(root, selector);
	return {
		supported: true,
		restart() {
			stop();
			stop = engine.watch(root, selector);
		},
	};
}
