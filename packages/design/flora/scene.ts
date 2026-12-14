/**
 * 一幅折枝花的画面：先把枝、叶、花记成带颜色名的形，最后按设色或白描写成 SVG。
 * 花种的画法只管「画什么」，遮挡、线的粗细、出场次序与复用都在这里统一处理。
 */

import { escapeXml, num, uid } from '../svg.ts';
import { type Box, emptyBox, growBox, mergeBox, type Path, type Pt } from './geom.ts';
import { type ColorKey, type Colors, paint } from './paint.ts';

/**
 * 形的角色，决定两种画法下它怎么出现：
 * - body：实体。设色时填本色、有 edge 就勾边；白描时填纸色、用金线勾边，于是盖住后面的线。
 * - tint：分染的色层，只在设色时出现。
 * - vein：只有线（叶脉、花脉、花丝）。设色用 color，白描用金线。
 * - dot：圆点（花药、苔点），写成零长度的线段配圆头线帽，w 是直径。设色用 color，白描用金线。
 */
export type Role = 'body' | 'tint' | 'vein' | 'dot';

export interface Shape {
	path: Path;
	role: Role;
	color: ColorKey;
	/** body 的勾边色；不给就不勾（没骨）。白描时总会勾。 */
	edge?: ColorKey;
	/** 线宽：body 的勾边或 vein 的线。不给时按所属元素的种类取默认值。 */
	w?: number;
	/** 只对 tint 有效：半透的色层叠在本色上，分染的过渡更柔。 */
	opacity?: number;
}

export type ItemKind = 'branch' | 'leaf' | 'flower' | 'bud';

/** 复用的一组形（一朵花、一片叶）。坐标以它自己的原点为准，r 是外接圆半径。 */
export interface Def {
	key: string;
	shapes: Shape[];
	r: number;
}

/** 一组形离原点最远处的估计（按各形外包框的四角），给 Def 的 r 用。 */
export function radius(shapes: readonly Shape[]): number {
	let r = 0;
	for (const shape of shapes) {
		const b = shape.path.bounds();
		r = Math.max(
			r,
			Math.hypot(b.x0, b.y0),
			Math.hypot(b.x1, b.y1),
			Math.hypot(b.x0, b.y1),
			Math.hypot(b.x1, b.y0),
		);
	}
	return r;
}

/** 把一组形做成可复用的 Def。key 在同一幅图里要唯一。 */
export const makeDef = (key: string, shapes: Shape[]): Def => ({ key, shapes, r: radius(shapes) });

export interface Placement {
	def: Def;
	at: Pt;
	/** 旋转角，弧度。 */
	rot?: number;
	scale?: number;
	/** 左右翻转（叶的正反、花的朝向）。 */
	flip?: boolean;
}

export interface Item {
	kind: ItemKind;
	/** 出场次序，越小越早。只比大小，最后会压成连续的整数。 */
	step: number;
	/** 生长动画的原点：枝的起点、叶柄、花托。 */
	origin: Pt;
	/** 画的先后：小的在下。同一层里按加入的先后。 */
	z: number;
	shapes?: Shape[];
	/** 复用的形，可以有几处（复叶的几片小叶）。 */
	uses?: Placement[];
	/** 入画的那根：切口本就压在画框边上，量越界时不算它。 */
	entry?: boolean;
}

export interface RenderOptions {
	mode: 'color' | 'line';
	colors: Colors;
	/** 用来给 defs 取 id 的输入，保证同一页里不同的图不相撞。 */
	idParts: readonly (string | number)[];
	label?: string;
	/** 白描时整体的线宽倍数：小图要相对粗一些。 */
	lineScale?: number;
	/** 入画点：悬停时整枝绕它轻轻一动。 */
	anchor: Pt;
}

/** 各种元素在白描时的默认线宽（画框单位），设色时勾边取它的一半多一点。 */
const defaultLine: Record<ItemKind, number> = { branch: 1.6, leaf: 0.9, flower: 0.8, bud: 0.8 };

export class Scene {
	readonly items: Item[] = [];
	readonly width: number;
	readonly height: number;
	constructor(width: number, height: number) {
		this.width = width;
		this.height = height;
	}

	add(item: Item): Item {
		this.items.push(item);
		return item;
	}

	/** 整幅画的外包框（复用的元素按外接圆估计）。 */
	/** 全部元素的外包框；skipEntry 时不算入画的那根。 */
	bounds(skipEntry = false): Box {
		const box = emptyBox();
		for (const item of this.items) {
			if (skipEntry && item.entry) continue;
			for (const shape of item.shapes ?? []) mergeBox(box, shape.path.bounds());
			for (const u of item.uses ?? []) growBox(box, u.at, u.def.r * (u.scale ?? 1));
		}
		return box;
	}

	/** 拿掉某一类元素，例如空枝不要开着的花。 */
	prune(kind: ItemKind): void {
		for (let i = this.items.length - 1; i >= 0; i--)
			if (this.items[i]?.kind === kind) this.items.splice(i, 1);
	}

	/** 着墨的外包框：复用的元素按实际的形量，不按外接圆估，给需要贴着画框摆正的小图用。 */
	inkBounds(): Box {
		const box = emptyBox();
		for (const item of this.items) {
			for (const shape of item.shapes ?? []) mergeBox(box, shape.path.bounds());
			for (const u of item.uses ?? []) {
				const s = u.scale ?? 1;
				const cos = Math.cos(u.rot ?? 0);
				const sin = Math.sin(u.rot ?? 0);
				const place = (p: Pt): Pt => {
					const x = (u.flip ? -p[0] : p[0]) * s;
					const y = p[1] * s;
					return [u.at[0] + x * cos - y * sin, u.at[1] + x * sin + y * cos];
				};
				for (const shape of u.def.shapes) mergeBox(box, shape.path.map(place).bounds());
			}
		}
		return box;
	}

	/** 以 anchor 为中心整体缩放，线宽一起缩。 */
	scaleAbout(anchor: Pt, s: number): void {
		const f = (p: Pt): Pt => [
			anchor[0] + (p[0] - anchor[0]) * s,
			anchor[1] + (p[1] - anchor[1]) * s,
		];
		for (const item of this.items) {
			item.origin = f(item.origin);
			if (item.shapes) {
				item.shapes = item.shapes.map((shape) => ({
					...shape,
					path: shape.path.map(f),
					...(shape.w === undefined ? {} : { w: shape.w * s }),
				}));
			}
			if (item.uses)
				item.uses = item.uses.map((u) => ({ ...u, at: f(u.at), scale: (u.scale ?? 1) * s }));
		}
	}

	translate(dx: number, dy: number): void {
		const f = (p: Pt): Pt => [p[0] + dx, p[1] + dy];
		for (const item of this.items) {
			item.origin = f(item.origin);
			if (item.shapes)
				item.shapes = item.shapes.map((shape) => ({ ...shape, path: shape.path.map(f) }));
			if (item.uses) item.uses = item.uses.map((u) => ({ ...u, at: f(u.at) }));
		}
	}
}

/**
 * 把整幅画收进画框：以入画点为中心缩小到不出框，再沿入画的那条边平移。
 * 入画点在左边缘时可以上下移，在下边缘时可以左右移，在角上时只缩放；这样入画的一端始终贴着画框。
 * 返回的 spill 是入画那条边上越界的量，为 0 才算收好。
 */
export function fitFrame(
	scene: Scene,
	anchor: Pt,
	margin: number,
): { scale: number; anchor: Pt; spill: number } {
	const { width: W, height: H } = scene;
	const onLeft = anchor[0] <= 0.01;
	const onBottom = anchor[1] >= H - 0.01;
	const lo = (edge: boolean) => (edge ? 0 : margin);
	let box = scene.bounds();
	let s = 1;
	const limit = (extent: number, room: number) => {
		if (extent > 1e-6) s = Math.min(s, Math.max(0, room) / extent);
	};
	// 入画的那条边上不设限：以入画点为中心缩放解决不了那一侧，由花种自己保证枝不往画外长。
	limit(box.x1 - anchor[0], W - margin - anchor[0]);
	if (!onLeft) limit(anchor[0] - box.x0, anchor[0] - lo(onLeft));
	if (!onBottom) limit(box.y1 - anchor[1], H - lo(onBottom) - anchor[1]);
	limit(anchor[1] - box.y0, anchor[1] - margin);
	if (s < 1) scene.scaleAbout(anchor, s);
	box = scene.bounds();
	let dx = 0;
	let dy = 0;
	if (onLeft && !onBottom) {
		if (box.y0 < margin) dy = margin - box.y0;
		else if (box.y1 > H - margin) dy = H - margin - box.y1;
	} else if (onBottom && !onLeft) {
		if (box.x0 < margin) dx = margin - box.x0;
		else if (box.x1 > W - margin) dx = W - margin - box.x1;
	}
	if (dx || dy) scene.translate(dx, dy);
	// 入画那条边上缩放管不到：除了入画的那根，别的元素越过这条边多少，交给调用方换一路随机重长。
	const rest = scene.bounds(true);
	const spill = Math.max(0, onLeft ? -rest.x0 : 0) + Math.max(0, onBottom ? rest.y1 - H : 0);
	return { scale: s, anchor: [anchor[0] + dx, anchor[1] + dy], spill };
}

/**
 * 单朵的小图：按着墨的外包框把花放大或缩小到长边占满画框（留 margin），再移到正中。
 * 正面的圆花、侧面的花、成簇的花这样收出来大小一致，并排成一列时不会有的大有的小。
 */
export function fillFrame(scene: Scene, margin: number): Pt {
	const box = scene.inkBounds();
	const extent = Math.max(box.x1 - box.x0, box.y1 - box.y0);
	const room = Math.min(scene.width, scene.height) - margin * 2;
	const center: Pt = [(box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2];
	if (extent > 1e-6) scene.scaleAbout(center, room / extent);
	scene.translate(scene.width / 2 - center[0], scene.height / 2 - center[1]);
	return [scene.width / 2, scene.height / 2];
}

const kindClass: Record<ItemKind, string> = {
	branch: 'fl-b',
	leaf: 'fl-l',
	flower: 'fl-f',
	bud: 'fl-u',
};

/** 一个形写出来的样子：路径与它的颜色、线宽属性。属性相同的相邻几个形可以共用一个 g。 */
interface Painted {
	d: string;
	/** 填色的属性，例如 fill="…"。 */
	fill: string;
	/** 描线的属性；不描线时为空。 */
	stroke: string;
}

function paintShape(shape: Shape, kind: ItemKind, o: RenderOptions, k = 1): Painted | null {
	// defs 里的形放大 k 倍、写成整数，用的时候再缩回去：小数点与前导 0 都省掉了。
	const d = k === 1 ? shape.path.d() : shape.path.map(([x, y]) => [x * k, y * k]).d(0);
	const c = (key: ColorKey) => paint(key, o.colors);
	const w = (shape.w ?? defaultLine[kind]) * k;
	const stroke = (color: string, width: number) =>
		`stroke="${color}" stroke-width="${num(width, 2)}"`;
	if (o.mode === 'color') {
		switch (shape.role) {
			case 'body':
				return {
					d,
					fill: `fill="${c(shape.color)}"`,
					stroke: shape.edge ? stroke(c(shape.edge), w * 0.55) : '',
				};
			case 'tint':
				return {
					d,
					fill:
						shape.opacity === undefined
							? `fill="${c(shape.color)}"`
							: `fill="${c(shape.color)}" fill-opacity="${num(shape.opacity, 2)}"`,
					stroke: '',
				};
			case 'vein':
			case 'dot':
				return { d, fill: 'fill="none"', stroke: stroke(c(shape.color), w) };
		}
	}
	const lw = w * (o.lineScale ?? 1);
	switch (shape.role) {
		case 'body':
			return { d, fill: `fill="${c('ground')}"`, stroke: stroke(c('line'), lw) };
		case 'tint':
			return null;
		case 'vein':
			return { d, fill: 'fill="none"', stroke: stroke(c('line'), lw * 0.75) };
		case 'dot':
			return { d, fill: 'fill="none"', stroke: stroke(c('line'), w) };
	}
}

/**
 * 写出一串形，尽量少重复属性：最常见的描线属性提到外层的 g 上，各形只写与它不同的部分；
 * 属性完全相同的相邻几个形再合进一个 g。各形仍是独立的 path，前面的瓣照样盖住后面瓣的勾线。
 */
function shapesSvg(shapes: readonly Shape[], kind: ItemKind, o: RenderOptions, k = 1): string {
	const painted = shapes.map((shape) => paintShape(shape, kind, o, k)).filter((p) => p !== null);
	const counts = new Map<string, number>();
	for (const p of painted) counts.set(p.stroke, (counts.get(p.stroke) ?? 0) + 1);
	let common = '';
	let most = 0;
	for (const [stroke, n] of counts) {
		if (n > most) {
			common = stroke;
			most = n;
		}
	}
	// 外层描线只在能省字的时候提出来：至少三个形共用。
	if (most < 3) common = '';
	const own = (p: Painted) =>
		p.stroke === common ? p.fill : p.stroke ? `${p.fill} ${p.stroke}` : `${p.fill} stroke="none"`;
	let out = '';
	for (let i = 0; i < painted.length; ) {
		const attrs = own(painted[i] as Painted);
		let j = i;
		while (j < painted.length && own(painted[j] as Painted) === attrs) j++;
		if (j - i === 1) out += `<path d="${(painted[i] as Painted).d}" ${attrs}/>`;
		else {
			out += `<g ${attrs}>${painted
				.slice(i, j)
				.map((p) => `<path d="${p.d}"/>`)
				.join('')}</g>`;
		}
		i = j;
	}
	return common ? `<g ${common}>${out}</g>` : out;
}

/** defs 里坐标放大的倍数，见 paintShape。 */
const DEF_K = 10;

function useSvg(p: Placement, id: string): string {
	const parts = [`translate(${num(p.at[0])} ${num(p.at[1])})`];
	if (p.rot) parts.push(`rotate(${num((p.rot * 180) / Math.PI)})`);
	const s = (p.scale ?? 1) / DEF_K;
	parts.push(p.flip ? `scale(${num(-s, 3)} ${num(s, 3)})` : `scale(${num(s, 3)})`);
	return `<use href="#${id}" transform="${parts.join('')}"/>`;
}

export interface Rendered {
	svg: string;
	steps: number;
}

/** 写成完整的 svg。vars 模式带出场次序与动画用的类；写死色值时什么类和内联样式都不带。 */
export function render(scene: Scene, o: RenderOptions): Rendered {
	const animate = o.colors === 'vars';
	const order = [...new Set(scene.items.map((item) => item.step))].sort((a, b) => a - b);
	const rank = new Map(order.map((step, i) => [step, i]));
	const items = scene.items
		.map((item, index) => ({ item, index }))
		.sort((a, b) => a.item.z - b.item.z || a.index - b.index)
		.map(({ item }) => item);

	const defs = new Map<Def, string>();
	const idOf = (def: Def) => {
		let id = defs.get(def);
		if (!id) {
			id = uid(...o.idParts, def.key);
			defs.set(def, id);
		}
		return id;
	};

	const wrap = (item: Item, inner: string) => {
		if (!animate) return inner;
		// 花与花苞绕自身中心开放，由 CSS 的 fill-box 定原点，不必逐个写。
		if (item.kind === 'flower' || item.kind === 'bud') {
			return `<g class="${kindClass[item.kind]}" style="--i:${rank.get(item.step)}">${inner}</g>`;
		}
		const [x, y] = item.origin;
		return `<g class="${kindClass[item.kind]}" style="--i:${rank.get(item.step)};transform-origin:${num(x)}px ${num(y)}px">${inner}</g>`;
	};
	const body = (item: Item) => {
		let out = shapesSvg(item.shapes ?? [], item.kind, o);
		for (const u of item.uses ?? []) out += useSvg(u, idOf(u.def));
		return out;
	};

	let out = '';
	let groupDefs = '';
	for (let i = 0; i < items.length; ) {
		const item = items[i] as Item;
		// 白描时，同一层里相连的枝合成一组：先整组描粗边、再整组填纸色，交接处的线互相盖掉，只留外轮廓。
		// 这组形只在 defs 里写一次，用两次 use 引用；整组作为一根枝一起生长。
		if (o.mode === 'line' && item.kind === 'branch') {
			let j = i;
			while (j < items.length && items[j]?.kind === 'branch' && items[j]?.z === item.z) j++;
			const group = items.slice(i, j);
			const shapes = group.flatMap((b) => b.shapes ?? []);
			const bodies = shapes.filter((shape) => shape.role === 'body');
			const rest = shapes.filter((shape) => shape.role !== 'body');
			const id = uid(...o.idParts, 'branch', item.z);
			const lw = (bodies[0]?.w ?? defaultLine.branch) * (o.lineScale ?? 1);
			groupDefs += `<g id="${id}">${bodies.map((shape) => `<path d="${shape.path.d()}"/>`).join('')}</g>`;
			const ground = paint('ground', o.colors);
			out += wrap(
				item,
				`<use href="#${id}" fill="${ground}" stroke="${paint('line', o.colors)}" stroke-width="${num(lw * 2, 2)}"/><use href="#${id}" fill="${ground}"/>${shapesSvg(rest, 'branch', o)}`,
			);
			i = j;
			continue;
		}
		out += wrap(item, body(item));
		i++;
	}

	let defsSvg = groupDefs;
	for (const [def, id] of defs) {
		const kind =
			scene.items.find((item) => item.uses?.some((u) => u.def === def))?.kind ?? 'flower';
		defsSvg += `<g id="${id}">${shapesSvg(def.shapes, kind, o, DEF_K)}</g>`;
	}

	const { width: W, height: H } = scene;
	const a11y = o.label ? `role="img"><title>${escapeXml(o.label)}</title>` : 'aria-hidden="true">';
	const cls = animate ? ` class="flora" style="--n:${order.length}"` : '';
	const svg =
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"${cls} stroke-linecap="round" stroke-linejoin="round" ${a11y}` +
		(defsSvg ? `<defs>${defsSvg}</defs>` : '') +
		// 没有枝（单朵）时不必整枝摆动，省掉这一层。
		(animate && scene.items.some((item) => item.kind === 'branch')
			? `<g class="fl-all" style="transform-origin:${num(o.anchor[0])}px ${num(o.anchor[1])}px">${out}</g>`
			: out) +
		'</svg>';
	return { svg, steps: order.length };
}
