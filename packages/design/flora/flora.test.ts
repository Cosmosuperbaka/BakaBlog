import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
	type FloraAspect,
	type FloraFormat,
	type FloraMode,
	flora,
	palettes,
	species,
} from './index.ts';
import { colorKeys } from './paint.ts';
import { table } from './species.ts';

const formats: FloraFormat[] = ['spray', 'sprig', 'bloom'];
const aspects: FloraAspect[] = ['wide', 'square', 'tall'];
const modes: FloraMode[] = ['color', 'line'];
const drawn = table.filter((e) => e.draw).map((e) => e.month);
const seeds = ['台风过境的第三天', 'Rust 里的生命周期', '冬至', '咖啡与猫', '雨夜', '旧书摊'];

const frame = (format: FloraFormat, aspect: FloraAspect): [number, number] =>
	format === 'sprig'
		? [120, 120]
		: format === 'bloom'
			? [32, 32]
			: aspect === 'wide'
				? [600, 400]
				: aspect === 'square'
					? [400, 400]
					: [400, 600];

/** 解析 d 属性，返回全部端点与控制点的绝对坐标（控制点的外包框是曲线外包框的上界）。 */
function pathPoints(d: string): [number, number][] {
	const tokens = d.match(/[MLCSQZmlcsqz]|-?(?:\d+\.?\d*|\.\d+)/g) ?? [];
	const out: [number, number][] = [];
	let cur: [number, number] = [0, 0];
	let start: [number, number] = [0, 0];
	let cmd = '';
	const arity: Record<string, number> = { m: 1, l: 1, c: 3, s: 2, q: 2 };
	for (let i = 0; i < tokens.length; ) {
		const t = tokens[i] as string;
		if (/[a-zA-Z]/.test(t)) {
			cmd = t;
			i++;
			if (cmd === 'z' || cmd === 'Z') {
				cur = start;
				continue;
			}
		}
		const n = arity[cmd.toLowerCase()] ?? 1;
		const rel = cmd === cmd.toLowerCase();
		let end: [number, number] = cur;
		for (let k = 0; k < n; k++) {
			const x = Number(tokens[i++]);
			const y = Number(tokens[i++]);
			const p: [number, number] = rel ? [cur[0] + x, cur[1] + y] : [x, y];
			out.push(p);
			end = p;
		}
		if (cmd === 'M' || cmd === 'm') start = end;
		cur = end;
	}
	return out;
}

function checkInside(svg: string, W: number, H: number): void {
	const defs = svg.match(/<defs>(.*)<\/defs>/)?.[1] ?? '';
	const radius = new Map<string, number>();
	for (const g of defs.split('<g id="').slice(1)) {
		const id = g.slice(0, g.indexOf('"'));
		let r = 0;
		for (const [, d] of g.matchAll(/ d="([^"]+)"/g)) {
			for (const [x, y] of pathPoints(d as string)) r = Math.max(r, Math.hypot(x, y));
		}
		radius.set(id, r);
	}
	const body = svg.replace(/<defs>.*<\/defs>/, '');
	const tol = 0.6;
	for (const [, d] of body.matchAll(/ d="([^"]+)"/g)) {
		for (const [x, y] of pathPoints(d as string)) {
			expect(x).toBeGreaterThanOrEqual(-tol);
			expect(y).toBeGreaterThanOrEqual(-tol);
			expect(x).toBeLessThanOrEqual(W + tol);
			expect(y).toBeLessThanOrEqual(H + tol);
		}
	}
	// 复用的元素：以平移点为圆心、按 defs 里的最远点乘缩放估一个圆，圆不出框。
	for (const [, id, tx, ty, s] of body.matchAll(
		/href="#([^"]+)" transform="translate\(([-\d.]+) ([-\d.]+)\)(?:rotate\([-\d.]+\))?scale\((-?[\d.]+)/g,
	)) {
		const r = (radius.get(id as string) ?? 0) * Math.abs(Number(s));
		expect(Number(tx) - r).toBeGreaterThanOrEqual(-tol);
		expect(Number(ty) - r).toBeGreaterThanOrEqual(-tol);
		expect(Number(tx) + r).toBeLessThanOrEqual(W + tol);
		expect(Number(ty) + r).toBeLessThanOrEqual(H + tol);
	}
}

describe('折枝花', () => {
	it('十二个月都登记了花名；没有画法的月份报出明确的错误', () => {
		expect(species.map((s) => s.month)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
		for (const entry of table.filter((e) => !e.draw)) {
			expect(() => flora({ month: entry.month, seed: 'x' })).toThrow(entry.name);
		}
		expect(() => flora({ month: 13, seed: 'x' })).toThrow(RangeError);
	});

	it('各种取景、比例与画法都能生成，viewBox 符合约定，没有 NaN 与 undefined', () => {
		for (const month of drawn) {
			for (const format of formats) {
				for (const aspect of format === 'spray' ? aspects : (['square'] as const)) {
					for (const mode of modes) {
						const f = flora({
							month,
							seed: seeds[month % seeds.length] as string,
							format,
							aspect,
							mode,
						});
						const [W, H] = frame(format, aspect);
						expect(f.svg).toContain(`viewBox="0 0 ${W} ${H}"`);
						expect([f.width, f.height]).toEqual([W, H]);
						expect(f.svg).not.toMatch(/NaN|undefined|Infinity/);
						expect(f.steps).toBeGreaterThan(0);
					}
				}
			}
		}
	});

	it('同样的输入两次输出完全相同，换种子就不同', () => {
		for (const month of drawn) {
			const a = flora({ month, seed: '冬至', aspect: 'wide' });
			expect(flora({ month, seed: '冬至', aspect: 'wide' }).svg).toBe(a.svg);
			expect(flora({ month, seed: '夏至', aspect: 'wide' }).svg).not.toBe(a.svg);
		}
	});

	it('体积不超过上限', () => {
		const limit: Record<FloraFormat, number> = { spray: 20_000, sprig: 6_000, bloom: 1_500 };
		for (const month of drawn) {
			for (const seed of seeds) {
				for (const format of formats) {
					for (const aspect of format === 'spray' ? aspects : (['square'] as const)) {
						for (const mode of modes) {
							const { svg } = flora({ month, seed, format, aspect, mode });
							expect(
								svg.length,
								`${month} 月 ${seed} ${format} ${aspect} ${mode}`,
							).toBeLessThanOrEqual(limit[format]);
						}
					}
				}
			}
		}
	});

	it('所有坐标都在画框之内', () => {
		for (const month of drawn) {
			for (const seed of seeds) {
				for (const format of formats) {
					for (const aspect of format === 'spray' ? aspects : (['square'] as const)) {
						const [W, H] = frame(format, aspect);
						checkInside(flora({ month, seed, format, aspect, mode: 'line' }).svg, W, H);
					}
				}
			}
		}
	});

	it('id 都以 ui- 开头，两幅不同输入的图 id 不相交', () => {
		const ids = (svg: string) => [...svg.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
		for (const month of drawn) {
			const a = ids(flora({ month, seed: '冬至' }).svg);
			const b = ids(flora({ month, seed: '冬至', mode: 'line' }).svg);
			const c = ids(flora({ month, seed: '夏至' }).svg);
			expect(a.length).toBeGreaterThan(0);
			for (const id of [...a, ...b, ...c]) expect(id).toMatch(/^ui-/);
			for (const id of a) {
				expect(b).not.toContain(id);
				expect(c).not.toContain(id);
			}
			const refs = [...flora({ month, seed: '冬至' }).svg.matchAll(/href="#([^"]+)"/g)].map(
				(m) => m[1],
			);
			for (const ref of refs) expect(a).toContain(ref);
		}
	});

	it('vars 模式不写死色值；写死模式不含 var( 与动画用的类，能交给 resvg', () => {
		for (const month of drawn) {
			for (const mode of modes) {
				const vars = flora({ month, seed: '冬至', mode }).svg;
				expect(vars).not.toMatch(/(?:fill|stroke)="(?!var\(--fl-|none)|rgb\(/);
				for (const colors of [palettes.day, palettes.night]) {
					const fixed = flora({ month, seed: '冬至', mode, colors }).svg;
					expect(fixed).not.toMatch(/var\(|light-dark\(|color-mix\(|class=|style=/);
				}
			}
		}
	});

	it('同一组月份与种子，各种取景与画法的品种一致', () => {
		for (const month of drawn) {
			for (const seed of seeds) {
				const want = flora({ month, seed }).variety;
				for (const format of formats) {
					for (const aspect of aspects) {
						for (const mode of modes) {
							expect(flora({ month, seed, format, aspect, mode }).variety).toBe(want);
						}
					}
				}
			}
		}
	});

	it('给了说明就当作图片读出，不给就对读屏隐藏', () => {
		const month = drawn[0] as number;
		expect(flora({ month, seed: '冬至', label: '一枝<梅>' }).svg).toContain(
			'role="img"><title>一枝&lt;梅&gt;</title>',
		);
		expect(flora({ month, seed: '冬至' }).svg).toContain('aria-hidden="true"');
	});

	it('flora.css 的变量与调色板一一对应', () => {
		const css = readFileSync(join(import.meta.dirname, 'flora.css'), 'utf8');
		for (const key of colorKeys) {
			if (key === 'line' || key === 'ground') continue;
			expect(css).toContain(
				`--fl-${key}: light-dark(${palettes.day[key]}, ${palettes.night[key]});`,
			);
		}
		const tokens = readFileSync(join(import.meta.dirname, '../tokens.css'), 'utf8');
		expect(css).toContain('--fl-line: var(--gilt);');
		expect(css).toContain('--fl-ground: var(--indigo-paper);');
		expect(tokens).toContain(`--gilt: light-dark(${palettes.day.line}, ${palettes.night.line});`);
		expect(tokens).toContain(
			`--indigo-paper: light-dark(${palettes.day.ground}, ${palettes.night.ground});`,
		);
	});

	it('一幅 spray 在几毫秒内画完', () => {
		for (const month of drawn) flora({ month, seed: '预热' });
		const t0 = performance.now();
		let n = 0;
		for (const month of drawn) {
			for (const seed of seeds) {
				flora({ month, seed });
				n++;
			}
		}
		expect((performance.now() - t0) / n).toBeLessThan(15);
	});
});
