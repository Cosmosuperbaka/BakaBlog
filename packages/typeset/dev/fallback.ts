/**
 * 在真实浏览器里量回退率：同一批样文在一串版心宽度下逐一接管，统计没接管的段落、
 * 右缘没对齐的行，以及为了对齐重写了几次。
 *
 *   node dev/fallback.ts [chrome firefox webkit] [--fuzz=400] [--widths=密|疏] [--out=结果.json]
 *
 * 需要能解析到 playwright-core（可用 NODE_PATH 指过去），字体目录用 TYPESET_FONTS 指定。
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { bundle } from './bundle.ts';
import { curated, fuzz, type Sample } from './corpus.ts';

const { values, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		fuzz: { type: 'string', default: '400' },
		seed: { type: 'string', default: '20261223' },
		widths: { type: 'string', default: '密' },
		size: { type: 'string', default: '18' },
		out: { type: 'string' },
	},
});
const browsers = positionals.length ? positionals : ['chrome', 'firefox', 'webkit'];
const root = join(import.meta.dirname, '..');
const fontDir = process.env.TYPESET_FONTS ?? join(root, '..', 'design', '.cache', 'sources');
const monoDir = join(root, '..', 'design', 'fonts', 'vendor');

const written = [...curated, ...fuzz(Number(values.fuzz), Number(values.seed))];
const block = ({ id, html, lang }: Sample) =>
	`<p id="${id}"${lang ? ` lang="${lang}"` : ''}>${html}</p>`;
// 首字下沉：行高带小数时，浏览器取整后占两行还是三行说不准，逐档都试。
const capped = curated
	.filter(({ html }) => /^\p{Script=Han}/u.test(html))
	.slice(0, 12)
	.map(({ html, ...rest }, i) => ({
		...rest,
		id: `cap-${i}`,
		html: `<span class="cap" style="--lines:${2 + (i % 2)}">${html.slice(0, 1)}</span>${html.slice(1)}`,
	}));
// 页面自己写的对齐、折行与断词规则，引擎要么照着排，要么盖得住。
const styled = curated.slice(0, 10).map(({ html, ...rest }, i) => ({
	...rest,
	id: `${['mid', 'end', 'fit'][i % 3]}-${i}`,
	html,
}));
const samples = [...written, ...capped, ...styled];
const page = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>回退率</title>
<link rel="stylesheet" href="/typeset.css"><style>
@font-face{font-family:"Baka Serif";src:url(/font/NotoSerifSC-Regular.otf);font-weight:400}
@font-face{font-family:"Baka Serif Bold";src:url(/font/NotoSerifSC-Bold.otf);font-weight:700}
@font-face{font-family:"Baka Mono";src:url(/mono/mono-400.latin.woff2);font-weight:400}
body{margin:0;padding:24px}
main{font:400 ${values.size}px/2 "Baka Serif",serif;font-synthesis:none;hyphens:none}
p{margin:0 0 1em;text-indent:2em}
strong{font-family:"Baka Serif Bold","Baka Serif",serif;font-weight:700}
em,i{font-style:normal}
code,kbd{font-family:"Baka Mono","Baka Serif",monospace;font-size:.9em;padding:.1em .35em;border:1px solid #ccc}
sup,sub{font-size:.7em;line-height:0}
main p[id^=mid]{text-align:center;text-indent:0;text-wrap:balance}
main p[id^=end]{text-align:right}
main p[id^=fit]{text-align:justify;text-wrap:pretty;hyphens:auto;text-autospace:normal}
[id^=cap]{display:flow-root;text-indent:0;line-height:1.95}
.cap{float:left;font-size:3em;line-height:1;height:calc(var(--lines)*1.95em/3);margin-right:.15em}
a{text-decoration:underline}
</style><main lang="zh-CN">${samples.map(block).join('\n')}</main></html>`;

const engine = await bundle('./src/dom/index.ts');
const server = createServer((request, response) => {
	const path = new URL(request.url ?? '/', 'http://localhost').pathname;
	const send = (type: string, body: string | Buffer) => {
		response.writeHead(200, { 'content-type': type });
		response.end(body);
	};
	try {
		if (path === '/') send('text/html; charset=utf-8', page);
		else if (path === '/engine.js') send('text/javascript', engine);
		else if (path === '/typeset.css')
			send('text/css', readFileSync(join(root, 'src/dom/typeset.css')));
		else if (/^\/font\/[\w.-]+$/.test(path))
			send('font/otf', readFileSync(join(fontDir, path.slice(6))));
		else if (/^\/mono\/[\w.-]+$/.test(path))
			send('font/woff2', readFileSync(join(monoDir, path.slice(6))));
		else throw new Error('没有这个文件');
	} catch {
		response.writeHead(404);
		response.end();
	}
});
await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
const address = server.address();
const origin = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;

// 版心带小数很常见：em 换算、百分比、弹性布局都会产生。每一档都偏离整像素。
const widths =
	values.widths === '疏'
		? [262, 326, 390.5, 486, 612.3, 720]
		: Array.from({ length: 40 }, (_, i) => 240 + i * 12.37);

interface Row {
	width: number;
	rounds: number;
	skipped: [id: string, reason: string][];
	/** 重写之后右缘仍差 0.3 px 以上的段落。 */
	crooked: [id: string, error: number][];
	/** 单行放不下的段落。 */
	overflow: string[];
}
const playwright = createRequire(join(process.cwd(), 'x.js'))('playwright-core');
const report: Record<string, unknown> = {};
try {
	for (const name of browsers) {
		const browser = await (name === 'chrome'
			? playwright.chromium.launch({ channel: 'chrome' })
			: playwright[name].launch());
		try {
			const tab = await browser.newPage({ viewport: { width: 1000, height: 900 } });
			tab.on('pageerror', (error: Error) => console.error(`${name} 页面报错：`, error.message));
			await tab.goto(origin);
			const result: { ms: number; rows: Row[]; restored: boolean } = await tab.evaluate(
				async (widths: number[]) => {
					const url = '/engine.js';
					const { createTypesetter } = await import(url);
					await document.fonts.ready;
					const typesetter = createTypesetter();
					const main = document.querySelector('main') as HTMLElement;
					const blocks = [...document.querySelectorAll<HTMLElement>('main > p')];
					const original = main.innerHTML;
					const rows: Row[] = [];
					let ms = 0;
					for (const width of widths) {
						main.style.width = `${width}px`;
						const start = performance.now();
						typesetter.typeset(blocks);
						ms += performance.now() - start;
						const row: Row = { width, rounds: 0, skipped: [], crooked: [], overflow: [] };
						for (const element of blocks) {
							const { status, reason, error, rounds, plan } = typesetter.inspect(element);
							if (status !== 'set') row.skipped.push([element.id, reason]);
							row.rounds += rounds ?? 0;
							if (error > 0.3) row.crooked.push([element.id, error]);
							if (plan?.lines.some((line: { overflow: number }) => line.overflow))
								row.overflow.push(element.id);
						}
						rows.push(row);
					}
					typesetter.reset(blocks);
					return { ms, rows, restored: main.innerHTML === original };
				},
				widths,
			);
			const total = samples.length * widths.length;
			const count = (pick: (row: Row) => { length: number }) =>
				result.rows.reduce((sum, row) => sum + pick(row).length, 0);
			const skipped = count((row) => row.skipped),
				crooked = count((row) => row.crooked),
				rounds = result.rows.reduce((sum, row) => sum + row.rounds, 0);
			console.log(
				`${name}：共 ${total} 段次，未接管 ${skipped}（${((skipped / total) * 100).toFixed(3)}%），` +
					`右缘不齐 ${crooked}，放不下 ${count((row) => row.overflow)}，重写 ${rounds} 次，` +
					`还原${result.restored ? '一致' : '不一致'}，用时 ${result.ms.toFixed(0)} ms`,
			);
			const reasons = new Map(result.rows.flatMap((row) => row.skipped));
			if (reasons.size)
				console.log('  未接管：', [...reasons].map((item) => item.join(' ')).join('、'));
			for (const row of result.rows.filter((row) => row.crooked.length).slice(0, 8))
				console.log(
					`  宽 ${row.width.toFixed(2)} 不齐：`,
					row.crooked
						.slice(0, 6)
						.map(([id, error]) => `${id} ${error.toFixed(2)}`)
						.join('、'),
				);
			const wide = new Set(result.rows.flatMap((row) => row.overflow));
			if (wide.size) console.log('  放不下：', [...wide].slice(0, 12).join('、'));
			report[name] = { total, ...result };
		} finally {
			await browser.close();
		}
	}
} finally {
	server.close();
}
if (values.out) writeFileSync(values.out, `${JSON.stringify(report, null, '\t')}\n`);
