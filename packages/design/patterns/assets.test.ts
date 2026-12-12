import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { listAssets } from './assets.ts';

const dir = join(import.meta.dirname, 'assets');
const assets = listAssets();

type P = [number, number];

/** 把本包生成的路径（M m l h v q z）拆成一段段子路径，换算成绝对坐标。 */
function subpaths(d: string): P[][] {
	const out: P[][] = [];
	let cur: P = [0, 0];
	let start: P = [0, 0];
	let path: P[] = [];
	for (const [, cmd, args] of d.matchAll(/([MmLlHhVvQqZz])([^MmLlHhVvQqZz]*)/g)) {
		const nums = (args?.match(/-?(?:\d+\.?\d*|\.\d+)/g) ?? []).map(Number);
		switch (cmd) {
			case 'M':
			case 'm': {
				if (path.length > 0) out.push(path);
				const [x = 0, y = 0] = nums;
				cur = cmd === 'M' ? [x, y] : [cur[0] + x, cur[1] + y];
				start = cur;
				path = [cur];
				for (let i = 2; i < nums.length; i += 2) {
					cur = [cur[0] + (nums[i] as number), cur[1] + (nums[i + 1] as number)];
					path.push(cur);
				}
				break;
			}
			case 'l':
				for (let i = 0; i < nums.length; i += 2) {
					cur = [cur[0] + (nums[i] as number), cur[1] + (nums[i + 1] as number)];
					path.push(cur);
				}
				break;
			case 'h':
				for (const n of nums) {
					cur = [cur[0] + n, cur[1]];
					path.push(cur);
				}
				break;
			case 'q':
				for (let i = 0; i < nums.length; i += 4) {
					path.push([cur[0] + (nums[i] as number), cur[1] + (nums[i + 1] as number)]);
					cur = [cur[0] + (nums[i + 2] as number), cur[1] + (nums[i + 3] as number)];
					path.push(cur);
				}
				break;
			case 'z':
			case 'Z':
				cur = start;
				break;
			default:
				throw new Error(`测试的解析器不认识 ${cmd}`);
		}
	}
	if (path.length > 0) out.push(path);
	return out;
}

/** 平铺素材里的每个图形：路径的子路径，以及椭圆（按外包框的四角记）。 */
function shapes(svg: string): P[][] {
	const list: P[][] = [];
	for (const [, d] of svg.matchAll(/ d="([^"]*)"/g)) list.push(...subpaths(d as string));
	for (const m of svg.matchAll(
		/<ellipse [^>]*cx="([\d.-]+)" cy="([\d.-]+)" rx="([\d.-]+)" ry="([\d.-]+)"/g,
	)) {
		const [cx, cy, rx, ry] = m.slice(1).map(Number) as [number, number, number, number];
		list.push([
			[cx - rx, cy - ry],
			[cx + rx, cy + ry],
		]);
	}
	return list;
}

function same(a: P[], b: P[], dx: number, dy: number): boolean {
	// 平移后各自取整到一位小数，个别坐标会差一个末位。
	return (
		a.length === b.length &&
		a.every(([x, y], i) => {
			const q = b[i] as P;
			return Math.abs(x + dx - q[0]) < 0.11 && Math.abs(y + dy - q[1]) < 0.11;
		})
	);
}

describe('蒙版素材', () => {
	it('提交进仓库的素材与生成器的输出逐字节一致（改了生成器要跑 build.ts）', () => {
		for (const asset of assets) {
			expect(readFileSync(join(dir, asset.file), 'utf8'), asset.file).toBe(asset.render());
		}
	});

	it('素材目录里没有清单之外的文件', () => {
		const files = readdirSync(dir).filter((f) => f.endsWith('.svg'));
		expect(files.sort()).toEqual(assets.map((a) => a.file).sort());
	});

	it('单个素材不超过 8 KB，坐标最多一位小数', () => {
		for (const asset of assets) {
			const svg = asset.render();
			expect(svg.length, asset.file).toBeLessThanOrEqual(8192);
			for (const [, d] of svg.matchAll(/ d="([^"]*)"/g)) {
				expect(d, asset.file).not.toMatch(/\.\d{2}/);
			}
			expect(svg, asset.file).not.toMatch(/NaN|Infinity/);
		}
	});

	it('平铺素材无缝：越过画框一边的图形，在对边有一份平移了一个周期的同样图形', () => {
		const tiled = assets.filter((a) => a.tile);
		expect(tiled.length).toBeGreaterThan(0);
		for (const asset of tiled) {
			const { width: w, height: h } = asset.tile as { width: number; height: number };
			const list = shapes(asset.render());
			let crossing = 0;
			for (const s of list) {
				const xs = s.map((p) => p[0]);
				const ys = s.map((p) => p[1]);
				const need: P[] = [];
				if (Math.min(...xs) < 0) need.push([w, 0]);
				if (Math.max(...xs) > w) need.push([-w, 0]);
				if (Math.min(...ys) < 0) need.push([0, h]);
				if (Math.max(...ys) > h) need.push([0, -h]);
				if (need.length > 0) crossing++;
				for (const [dx, dy] of need) {
					const found = list.some((o) => o !== s && same(s, o, dx, dy));
					expect(found, `${asset.file} 里有图形在 (${dx}, ${dy}) 方向缺少对边的一份`).toBe(true);
				}
			}
			// 一个越界的图形都没有，说明测试没测到东西。
			expect(crossing, asset.file).toBeGreaterThan(0);
		}
	});

	it('同样的种子永远给出同样的素材', () => {
		for (const asset of assets) expect(asset.render()).toBe(asset.render());
	});
});
