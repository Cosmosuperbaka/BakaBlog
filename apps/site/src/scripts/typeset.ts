import type { FontTable } from '@bakablog/typeset/font';

/** 交给引擎排的块。标题、图注与大字引文由浏览器均衡折行，代码与表格保持原样，都不交给引擎。 */
const selector = [
	'.prose > p',
	'.prose li > p',
	'.prose li:not(:has(> p, > ul, > ol))',
	'.prose blockquote:not(.md-pull) p',
].join(',');

/** 字体管线按字宽组出表，这里换成页面上的字体族名；某一组这页没用到字就不交给引擎。 */
const families: Record<string, string> = {
	serif: 'Baka Serif',
	bold: 'Baka Serif Bold',
	black: 'Baka Serif Black',
	mono: 'Baka Mono',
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
		const family = families[group];
		if (family) fonts[family] = table;
	}
	return fonts;
}

/** 启动排版引擎；不支持的环境由引擎自己退回原生排版。 */
export async function startTypeset() {
	const proses = document.querySelectorAll<HTMLElement>('.prose');
	if (proses.length === 0) return;
	const { createTypesetter } = await import('@bakablog/typeset/dom');
	const engine = await createTypesetter({
		fonts: await loadFonts(),
		probeWeights: { 'Baka Serif Bold': 700, 'Baka Serif Black': 900 },
	});
	if (!engine.supported) return;
	for (const prose of proses) prose.dataset.typeset = '';
	engine.watch(document.body, selector);
}
