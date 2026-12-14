/**
 * 折枝花生成器：按发表月份取花种，以标题为种子生成一枝花。纯函数，浏览器与 Node 都能跑。
 * 画法约定与新增花种的写法见 species.ts 与各花种文件开头的说明。
 */

import { createRng } from '../seed.ts';
import type { Drawing } from '../svg.ts';
import type { Pt } from './geom.ts';
import { type FloraPalette, palettes } from './paint.ts';
import { fillFrame, fitFrame, render, Scene } from './scene.ts';
import { type Ctx, type FloraAspect, type FloraFormat, table } from './species.ts';

export type { FloraPalette } from './paint.ts';
export type { FloraAspect, FloraFormat } from './species.ts';
export { palettes };
export type FloraMode = 'color' | 'line';

export interface FloraOptions {
	/** 1 到 12，决定花种。 */
	month: number;
	/** 一般是文章标题。同样的输入永远得到同样的花。 */
	seed: string;
	/** spray：完整的折枝，用在题头、分享图、花历；sprig：小枝，用在卡片与列表；bloom：单朵，用在进度线末端这类很小的位置。默认 spray。 */
	format?: FloraFormat;
	/** 只对 spray 有效：画框比例，wide 是 3:2，square 是 1:1，tall 是 2:3。默认 square。 */
	aspect?: FloraAspect;
	/** color：设色；line：金线白描。默认 color。 */
	mode?: FloraMode;
	/** vars：颜色全部引用 CSS 变量，随页面主题变化；传入调色板则把色值写死，得到一幅不依赖任何外部样式的图。默认 vars。 */
	colors?: 'vars' | FloraPalette;
	/** 给读屏用的说明。给了就输出 role="img" 与 title，不给就 aria-hidden。 */
	label?: string;
	/** 空枝：开着的花一朵不画，只留枝、叶与花苞。404 这类「花还没开」的地方用。默认 false。 */
	bare?: boolean;
}

export interface Flora extends Drawing {
	/** 花名，例如「梅」。 */
	name: string;
	/** 品种，例如「红梅」。同一组 month 与 seed 在各种取景、比例、画法下都一样。 */
	variety: string;
	/** 生长动画的总步数。 */
	steps: number;
}

/** 已经有画法的月份。页面给还没画好的月份找替补时用它。 */
export const drawnMonths: ReadonlySet<number> = new Set(
	table.filter((entry) => entry.draw).map((entry) => entry.month),
);

/** 十二种花的名字与月份，给花历、图例用。 */
export const species: readonly { month: number; name: string }[] = table.map(({ month, name }) => ({
	month,
	name,
}));

const frames: Record<FloraAspect, [number, number]> = {
	wide: [600, 400],
	square: [400, 400],
	tall: [400, 600],
};

/** 白描线宽的倍数与收框的留白：小图的线相对粗，留白相对窄。 */
const formatLine: Record<FloraFormat, { lineScale: number; margin: number }> = {
	spray: { lineScale: 1, margin: 12 },
	sprig: { lineScale: 1.35, margin: 4 },
	bloom: { lineScale: 1.4, margin: 1 },
};

export function flora(options: FloraOptions): Flora {
	const {
		month,
		seed,
		format = 'spray',
		aspect = 'square',
		mode = 'color',
		colors = 'vars',
		bare = false,
	} = options;
	const entry = table.find((e) => e.month === month);
	if (!entry) throw new RangeError(`月份必须是 1 到 12 的整数，收到 ${month}`);
	if (!entry.draw) throw new Error(`${month} 月的${entry.name}还没有画法`);
	const [W, H] = format === 'spray' ? frames[aspect] : format === 'sprig' ? [120, 120] : [32, 32];
	const root = createRng(`flora\u0000${month}\u0000${seed}`);
	const variety = entry.draw.variety(root.fork('variety'));
	const { lineScale, margin } = formatLine[format];
	const draw = entry.draw;
	const base = root.fork(`${format}\u0000${format === 'spray' ? aspect : ''}`);
	// 枝势是随机长出来的，偶尔会长得太开、收进画框后缩得太小，或者有枝叶越过入画的那条边。
	// 那就换一路随机重长：先要不越界，再取缩得最少的一次。试的次数与每次的种子都是定的，结果仍然只由输入决定。
	let best: { scene: Scene; anchor: Pt; scale: number; spill: number } | undefined;
	// 单朵没有入画的枝，不必重长：按着墨的大小摆正撑满，一列小花才一样大。
	if (format === 'bloom') {
		if (bare) throw new Error('单朵没有空枝的画法');
		const scene = new Scene(W, H);
		draw.bloom({ scene, rng: base, format, aspect, W, H }, variety);
		best = { scene, anchor: fillFrame(scene, margin), scale: 1, spill: 0 };
	}
	const better = (a: { scale: number; spill: number }, b: { scale: number; spill: number }) =>
		a.spill < b.spill - 1e-6 || (Math.abs(a.spill - b.spill) <= 1e-6 && a.scale > b.scale);
	for (let attempt = 0; format !== 'bloom' && attempt < 8; attempt++) {
		const scene = new Scene(W, H);
		const ctx: Ctx = {
			scene,
			rng: attempt === 0 ? base : base.fork(`retry${attempt}`),
			format,
			aspect,
			W,
			H,
		};
		const anchor = draw[format](ctx, variety);
		// 空枝先拿掉开着的花再收框，免得按花的位置留出一块空。
		if (bare) scene.prune('flower');
		const fitted = fitFrame(scene, anchor, margin);
		if (!best || better(fitted, best)) best = { scene, ...fitted };
		if (fitted.spill === 0 && fitted.scale > 0.92) break;
	}
	if (!best) throw new Error('折枝花没有画出来');
	const { scene, anchor } = best;
	const colorTag = colors === 'vars' ? 'vars' : JSON.stringify(colors);
	const { svg, steps } = render(scene, {
		mode,
		colors,
		lineScale,
		anchor,
		idParts: [month, seed, format, aspect, mode, colorTag, bare ? 'bare' : ''],
		...(options.label === undefined ? {} : { label: options.label }),
	});
	return { svg, width: W, height: H, name: entry.name, variety: variety.label, steps };
}
