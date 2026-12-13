/**
 * 折枝花样张：总览（三种底）、三种比例、小尺寸、生长动画，以及每个花种换十几个种子的一页。
 * 还没有画法的花种跳过。
 */
import {
	type FloraAspect,
	type FloraFormat,
	type FloraMode,
	flora,
	species,
} from '../flora/index.ts';
import { escapeXml } from '../svg.ts';
import type { Sheet } from './page.ts';

const seeds = [
	'台风过境的第三天',
	'写下来，就可以放心忘掉了',
	'Rust 里的生命周期',
	'头班车',
	'冬至',
	'旧书摊',
	'一个人的展览',
	'雨夜读红楼梦',
	'咖啡与猫',
	'城南旧事',
	'十二月的风',
	'用 SQLite 做全文检索',
];

const drawn = species.filter(({ month }) => {
	try {
		flora({ month, seed: 'probe', format: 'bloom' });
		return true;
	} catch {
		return false;
	}
});

type Ground = 'gold' | 'chalk' | 'indigo';
const groundMode: Record<Ground, FloraMode> = { gold: 'color', chalk: 'color', indigo: 'line' };

function art(
	month: number,
	seed: string,
	o: {
		ground: Ground;
		format?: FloraFormat;
		aspect?: FloraAspect;
		size?: number;
		caption?: string;
	},
): string {
	const f = flora({
		month,
		seed,
		mode: groundMode[o.ground],
		format: o.format ?? 'spray',
		aspect: o.aspect ?? 'square',
	});
	const style = o.size ? ` style="--w:${o.size}px"` : '';
	const caption = o.caption ?? `${f.variety} · ${seed}`;
	return `<figure class="art ${o.ground}"${style}>${f.svg}<figcaption>${escapeXml(caption)}</figcaption></figure>`;
}

const css = `
.art { margin: 0; inline-size: var(--w, 260px); }
.art svg { display: block; inline-size: 100%; block-size: auto; }
.art figcaption { margin-block-start: var(--s-1); font-size: var(--fs--2); color: var(--ink-soft); }
.gold svg { background: var(--leaf); }
.chalk svg { background: var(--chalk-hi); }
.indigo svg { background: var(--indigo-paper); }
.row { display: flex; flex-wrap: wrap; gap: var(--s-4); align-items: flex-start; margin-block-end: var(--s-6); }
h2 { font-size: var(--fs-1); font-weight: var(--w-display); margin: var(--s-6) 0 var(--s-3); }
.card { display: grid; gap: var(--s-2); justify-items: start; padding: var(--s-3); background: var(--chalk-hi); border-radius: var(--r-sheet); box-shadow: var(--shadow-sheet); color: var(--ink); text-decoration: none; }
.card.tech { background: var(--indigo-paper); color: var(--gilt); }
.card .art figcaption { display: none; }
button { font: inherit; padding: var(--s-1) var(--s-3); }
`;

const page = (name: string, title: string, body: string, extra: Partial<Sheet> = {}): Sheet => ({
	name,
	title,
	body,
	css,
	styles: ['flora/flora.css'],
	...extra,
});

function overview(): Sheet {
	const body = drawn
		.map(({ month, name }) => {
			const cells = seeds
				.slice(0, 3)
				.flatMap((seed) =>
					(['gold', 'chalk', 'indigo'] as const).map((ground) =>
						art(month, seed, { ground, size: 200 }),
					),
				);
			return `<h2>${month} 月 · ${name}</h2><div class="row">${cells.join('')}</div>`;
		})
		.join('');
	return page('flora', '折枝花 · 总览', body);
}

function aspects(): Sheet {
	const body = drawn
		.map(({ month, name }) => {
			const cells = (['wide', 'square', 'tall'] as const).flatMap((aspect) => [
				art(month, seeds[3] as string, {
					ground: 'gold',
					aspect,
					size: aspect === 'wide' ? 420 : aspect === 'square' ? 300 : 220,
					caption: aspect,
				}),
				art(month, seeds[3] as string, {
					ground: 'indigo',
					aspect,
					size: aspect === 'wide' ? 420 : aspect === 'square' ? 300 : 220,
					caption: `${aspect} 白描`,
				}),
			]);
			return `<h2>${month} 月 · ${name}</h2><div class="row">${cells.join('')}</div>`;
		})
		.join('');
	return page('flora-aspects', '折枝花 · 三种比例', body);
}

function small(): Sheet {
	const body = drawn
		.map(({ month, name }) => {
			const cards = [72, 96, 128]
				.flatMap((size) => [
					`<a class="card flora-host" href="#">${art(month, seeds[0] as string, { ground: 'chalk', format: 'sprig', size })}卡片</a>`,
					`<a class="card tech flora-host" href="#">${art(month, seeds[2] as string, { ground: 'indigo', format: 'sprig', size })}卡片</a>`,
				])
				.join('');
			const dots = [20, 28, 40]
				.flatMap((size) => [
					art(month, seeds[0] as string, {
						ground: 'chalk',
						format: 'bloom',
						size,
						caption: `${size}`,
					}),
					art(month, seeds[1] as string, {
						ground: 'gold',
						format: 'bloom',
						size,
						caption: `${size}`,
					}),
					art(month, seeds[2] as string, {
						ground: 'indigo',
						format: 'bloom',
						size,
						caption: `${size}`,
					}),
				])
				.join('');
			return `<h2>${month} 月 · ${name}</h2><div class="row">${cards}</div><div class="row">${dots}</div>`;
		})
		.join('');
	return page('flora-small', '折枝花 · 小枝与单朵', body);
}

function grow(): Sheet {
	const body = drawn
		.map(({ month, name }) => {
			const cells = [
				art(month, seeds[4] as string, { ground: 'chalk', size: 320 }),
				art(month, seeds[4] as string, { ground: 'indigo', size: 320 }),
				`<a class="card flora-host" href="#">${art(month, seeds[5] as string, { ground: 'chalk', format: 'sprig', size: 128 })}悬停这里</a>`,
			];
			return `<h2>${month} 月 · ${name}</h2><div class="row grow">${cells.join('')}</div>`;
		})
		.join('');
	return page(
		'flora-grow',
		'折枝花 · 生长与悬停',
		`<p><button type="button" id="replay">再长一次</button></p>${body}`,
		{
			script: `
const rows = document.querySelectorAll('.grow');
const play = () => {
	for (const row of rows) row.classList.remove('flora-grow');
	void document.body.offsetWidth;
	for (const row of rows) row.classList.add('flora-grow');
};
document.getElementById('replay').addEventListener('click', play);
play();
`,
		},
	);
}

/** 一个花种换十几个种子：设色与白描各一排，查有没有坏掉的种子。 */
function bySeed(month: number, name: string): Sheet {
	const cells = seeds.flatMap((seed) => [
		art(month, seed, { ground: 'gold', size: 230 }),
		art(month, seed, { ground: 'indigo', size: 230 }),
	]);
	const tall = seeds
		.slice(0, 6)
		.map((seed) => art(month, seed, { ground: 'chalk', aspect: 'tall', size: 200 }));
	const wide = seeds
		.slice(0, 6)
		.map((seed) => art(month, seed, { ground: 'chalk', aspect: 'wide', size: 300 }));
	return page(
		`flora-${String(month).padStart(2, '0')}`,
		`折枝花 · ${month} 月${name}`,
		`<div class="row">${cells.join('')}</div><div class="row">${tall.join('')}</div><div class="row">${wide.join('')}</div>`,
	);
}

export default function sheets(): Sheet[] {
	return [
		overview(),
		aspects(),
		small(),
		grow(),
		...drawn.map(({ month, name }) => bySeed(month, name)),
	];
}
