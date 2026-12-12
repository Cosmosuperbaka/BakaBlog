/**
 * 木本折枝的着花：沿枝取着花的位置，再在这些位置上分出正面花、侧转的花与花苞。
 * 梅、杏、桃、山茶这类花开在枝上的花种共用。
 */

import type { Rng } from '../seed.ts';
import type { Limb } from './branch.ts';
import { add, angleOf, dist, norm, type Pt, perp, polar } from './geom.ts';
import type { Def, Scene } from './scene.ts';

/** 能开花的位置：p 是花托，out 是花朝的方向，tip 表示枝梢（多半放花苞）。 */
export interface Site {
	p: Pt;
	out: number;
	tip: boolean;
	step: number;
}

/** 沿枝每隔一段取一个着花的位置，交替落在枝的两侧，花托贴着枝。 */
export function alongSites(l: Limb, gap: number, from: number, r: number, rng: Rng): Site[] {
	const sites: Site[] = [];
	let length = 0;
	for (let i = 1; i < l.pts.length; i++) length += dist(l.pts[i - 1] as Pt, l.pts[i] as Pt);
	let side = rng.sign();
	for (
		let s = from * length + rng.range(0, gap);
		s < length * 0.97;
		s += gap * rng.range(0.7, 1.3)
	) {
		const t = s / length;
		const { p, dir, w } = l.at(t);
		const normal = perp(dir);
		const up = norm(add(polar(angleOf(normal), side), [0, -0.7]));
		sites.push({
			p: add(p, polar(angleOf(normal), side * (w * 0.5 + r * 0.25))),
			out: angleOf(up),
			tip: false,
			step: l.step + t,
		});
		side = -side as 1 | -1;
	}
	const end = l.at(1);
	sites.push({
		p: add(end.p, polar(angleOf(end.dir), r * 0.3)),
		out: angleOf(end.dir),
		tip: true,
		step: l.step + 1,
	});
	return sites;
}

export interface Blooms {
	front: Def;
	turned: Def[];
	buds: Def[];
}

export interface BlossomOptions {
	/** 画眼：最大的一朵正面花放在离它最近的位置。 */
	focus: Pt;
	/** 最多开几朵、结几个苞。 */
	open: number;
	buds: number;
	r: number;
	anchor: Pt;
	/** 两朵花之间允许叠多少：越小越密。梅疏，取 0.82；杏桃成簇，取得小些。 */
	overlap?: number;
	/** 正面花在开着的花里占几成。 */
	frontShare?: number;
	z?: number;
	/** 花的出场次序从这里起算，排在叶之后。 */
	step?: number;
	/** 枝梢上没分到花的，补一个花苞，免得枝头光秃秃一根针。杏用。 */
	tipBuds?: boolean;
}

/**
 * 在候选位置上着花：先把最大的一朵正面花放在离画眼最近的位置，其余按随机顺序开花或结苞，
 * 互相不叠成一团。花按离入画点的远近依次开放。
 */
export function blossom(
	scene: Scene,
	sites: Site[],
	b: Blooms,
	o: BlossomOptions,
	rng: Rng,
): { p: Pt; r: number }[] {
	const overlap = o.overlap ?? 0.82;
	const frontShare = o.frontShare ?? 0.3;
	const placed: { p: Pt; r: number }[] = [];
	const free = (p: Pt, r: number) => placed.every((q) => dist(p, q.p) > (q.r + r) * overlap);
	const picks: { site: Site; def: Def; scale: number; front: boolean }[] = [];
	const focal = [...sites].sort((a, c) => dist(a.p, o.focus) - dist(c.p, o.focus))[0];
	if (focal) {
		picks.push({ site: focal, def: b.front, scale: 1, front: true });
		placed.push({ p: focal.p, r: b.front.r });
	}
	let open = 1;
	let buds = 0;
	const order = sites.map((site) => ({ site, key: rng() })).sort((a, c) => a.key - c.key);
	for (const { site } of order) {
		const wantBud = site.tip ? rng.chance(0.7) : rng.chance(0.4);
		const asBud = (wantBud && buds < o.buds) || open >= o.open;
		if (asBud && buds >= o.buds) continue;
		const def = asBud
			? rng.pick(b.buds)
			: b.turned.length === 0 || rng.chance(frontShare)
				? b.front
				: rng.pick(b.turned);
		const scale = asBud ? rng.range(0.75, 1.05) : rng.range(0.78, 0.95);
		const r = def.r * scale;
		if (!free(site.p, r)) continue;
		placed.push({ p: site.p, r });
		picks.push({ site, def, scale, front: def === b.front });
		if (asBud) buds++;
		else open++;
	}
	if (o.tipBuds) {
		for (const site of sites) {
			if (!site.tip || picks.some((q) => q.site === site)) continue;
			const def = rng.pick(b.buds);
			const scale = rng.range(0.75, 0.95);
			if (!free(site.p, def.r * scale)) continue;
			placed.push({ p: site.p, r: def.r * scale });
			picks.push({ site, def, scale, front: false });
		}
	}
	picks.sort((a, c) => dist(a.site.p, o.anchor) - dist(c.site.p, o.anchor));
	const step = o.step ?? 100;
	picks.forEach(({ site, def, scale, front }, i) => {
		scene.add({
			kind: def === b.front || b.turned.includes(def) ? 'flower' : 'bud',
			step: step + i,
			origin: site.p,
			z: o.z ?? 2,
			uses: [
				{
					def,
					at: site.p,
					rot: front ? rng.range(-0.6, 0.6) : site.out + Math.PI / 2,
					scale,
					flip: rng.chance(0.5),
				},
			],
		});
	});
	return placed;
}
