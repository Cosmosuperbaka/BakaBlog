/**
 * 样张用的占位图：用矿物色平涂的小画面，按需要的宽高比生成 SVG，写到样张目录的 prose-media/ 下。
 * 只给样张用，所以色值直接写在画里；正文样式里的颜色仍然一律引用令牌。
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { MediaInfo, ResolvedImage } from '@bakablog/markdown/render';
import { createRng } from '../../seed.ts';
import { outDir } from '../page.ts';

const c = {
	ink: '#2b261e',
	gold: '#d2b266',
	goldHi: '#ecd9a0',
	goldDeep: '#a9853a',
	ultra: '#24386f',
	ultraDeep: '#16214a',
	ultraHi: '#5b73b4',
	mala: '#2e7a64',
	malaHi: '#79b79a',
	cinn: '#b5342a',
	chalk: '#f4eddc',
	chalkLo: '#e6dcc2',
	gilt: '#e8d394',
};

interface Picture {
	width: number;
	height: number;
	/** 加载前的占位色。 */
	placeholder: string;
	body: string;
}

function svg({ width, height, body }: Picture) {
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${body}</svg>`;
}

/** 一条起伏的水线。 */
function wave(y: number, amp: number, width: number, len: number, stroke: string, sw = 2) {
	let d = `M0 ${y}`;
	for (let x = 0; x < width + len; x += len) {
		d += ` q${len / 4} ${-amp} ${len / 2} 0 t${len / 2} 0`;
	}
	return `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round"/>`;
}

/** 青海波：一排排同心的半圆，铺满一块海面。 */
function seigaiha(x0: number, y0: number, width: number, height: number, r: number, fill: string) {
	const rows: string[] = [];
	for (let row = 0, y = y0; y < y0 + height + r; row++, y += r / 2) {
		const shift = row % 2 ? r : 0;
		for (let x = x0 - r + shift; x < x0 + width + r; x += r * 2) {
			const rings = [1, 0.75, 0.5, 0.25]
				.map(
					(k, i) =>
						`<circle cx="${x}" cy="${y}" r="${r * k}" fill="${i % 2 ? fill : c.ultra}" stroke="${c.gilt}" stroke-opacity=".55" stroke-width="1.2"/>`,
				)
				.join('');
			rows.push(rings);
		}
	}
	return rows.join('');
}

function sky(width: number, height: number, top: string, bottom: string, id: string) {
	return `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient></defs><rect width="${width}" height="${height}" fill="url(#${id})"/>`;
}

function sea(): Picture {
	const [width, height] = [1600, 1000];
	const horizon = 560;
	const rng = createRng('sea');
	const flecks = Array.from({ length: 26 }, () => {
		const [x, y] = [rng() * width, rng() * horizon * 0.8];
		return `<rect x="${x}" y="${y}" width="${6 + rng() * 10}" height="${4 + rng() * 6}" fill="${c.goldHi}" opacity=".7" transform="rotate(${rng() * 60} ${x} ${y})"/>`;
	}).join('');
	return {
		width,
		height,
		placeholder: c.gold,
		body: `${sky(width, height, c.goldHi, c.gold, 's')}${flecks}
<circle cx="1180" cy="230" r="90" fill="${c.chalk}" opacity=".55"/>
<svg x="0" y="${horizon}" width="${width}" height="${height - horizon}">${seigaiha(0, 0, width, height - horizon, 70, c.ultraDeep)}</svg>
<path d="M0 640 L980 600 L980 618 L0 680 Z" fill="${c.ink}"/>
<path d="M610 606 l0 -46 m0 8 l-10 30 m10 -30 l12 28" stroke="${c.ink}" stroke-width="9" stroke-linecap="round" fill="none"/>
<circle cx="610" cy="548" r="12" fill="${c.ink}"/>
<path d="M616 572 Q760 430 900 470" stroke="${c.ink}" stroke-width="3" fill="none"/>
<path d="M900 470 L905 600" stroke="${c.ink}" stroke-width="1" fill="none" opacity=".6"/>`,
	};
}

function waveScene(): Picture {
	const [width, height] = [1500, 1000];
	const rng = createRng('wave');
	const spray = Array.from(
		{ length: 40 },
		() =>
			`<circle cx="${700 + rng() * 520}" cy="${180 + rng() * 220}" r="${3 + rng() * 9}" fill="${c.chalk}"/>`,
	).join('');
	return {
		width,
		height,
		placeholder: c.ultra,
		body: `${sky(width, height, c.goldHi, c.gold, 'w')}
<rect y="560" width="${width}" height="440" fill="${c.ultraDeep}"/>
${[600, 660, 720, 790, 860, 930].map((y, i) => wave(y, 16, width, 120 + i * 10, c.gilt, 2)).join('')}
<path d="M220 1000 C 380 620 620 300 980 270 C 1180 255 1290 340 1240 430 C 1200 500 1100 470 1110 400 C 1050 450 1000 560 1060 700 C 1110 820 1240 900 1500 940 L1500 1000 Z" fill="${c.ultra}"/>
${[0, 1, 2, 3, 4].map((i) => `<path d="M${320 + i * 40} 1000 C ${460 + i * 30} 680 ${660 + i * 20} ${380 + i * 25} ${960 - i * 10} ${330 + i * 30}" fill="none" stroke="${c.gilt}" stroke-width="3" opacity=".8"/>`).join('')}
${spray}`,
	};
}

function back(): Picture {
	const [width, height] = [800, 1000];
	return {
		width,
		height,
		placeholder: c.goldDeep,
		body: `${sky(width, height, c.goldHi, c.goldDeep, 'b')}
<rect y="520" width="${width}" height="480" fill="${c.ultraDeep}"/>
${[560, 610, 660, 720].map((y) => wave(y, 10, width, 90, c.gilt, 1.5)).join('')}
<rect y="760" width="${width}" height="240" fill="${c.ink}"/>
<circle cx="400" cy="560" r="34" fill="${c.ink}"/>
<path d="M340 760 L350 640 Q400 590 450 640 L460 760 Z" fill="${c.ink}"/>
<path d="M440 640 Q560 470 700 420" stroke="${c.ink}" stroke-width="5" fill="none"/>
<rect x="300" y="700" width="40" height="60" fill="${c.cinn}"/>`,
	};
}

function gulls(): Picture {
	const [width, height] = [2100, 900];
	const rng = createRng('gulls');
	const birds = Array.from({ length: 9 }, () => {
		const x = 200 + rng() * 1700;
		const y = 120 + rng() * 380;
		const s = 18 + rng() * 26;
		return `<path d="M${x - s} ${y} q${s / 2} ${-s / 2} ${s} 0 q${s / 2} ${-s / 2} ${s} 0" fill="none" stroke="${c.ink}" stroke-width="5" stroke-linecap="round"/>`;
	}).join('');
	return {
		width,
		height,
		placeholder: c.chalkLo,
		body: `${sky(width, height, c.chalk, c.goldHi, 'g')}
<rect y="620" width="${width}" height="280" fill="${c.ultra}"/>
${[650, 700, 760, 830].map((y, i) => wave(y, 6 + i * 3, width, 160, c.gilt, 1.5)).join('')}
<path d="M1500 620 l40 -70 l40 70 Z" fill="${c.ultraDeep}"/>
${birds}`,
	};
}

function reeds(): Picture {
	const [width, height] = [2400, 1000];
	const rng = createRng('reeds');
	const stalks = Array.from({ length: 70 }, () => {
		const x = rng() * width;
		const h = 380 + rng() * 420;
		const bend = (rng() - 0.5) * 120;
		const color = rng() > 0.4 ? c.mala : c.goldDeep;
		return `<path d="M${x} ${height} Q${x + bend / 2} ${height - h / 2} ${x + bend} ${height - h}" stroke="${color}" stroke-width="${3 + rng() * 5}" fill="none"/><ellipse cx="${x + bend}" cy="${height - h - 20}" rx="9" ry="34" fill="${c.goldDeep}" transform="rotate(${bend / 6} ${x + bend} ${height - h})"/>`;
	}).join('');
	return {
		width,
		height,
		placeholder: c.malaHi,
		body: `${sky(width, height, c.goldHi, c.chalk, 'r')}
<rect y="560" width="${width}" height="440" fill="${c.ultraHi}"/>
${[600, 660, 730, 810, 900].map((y) => wave(y, 8, width, 140, c.chalk, 2)).join('')}
${stalks}`,
	};
}

function shell(): Picture {
	const [width, height] = [900, 900];
	const ribs = Array.from({ length: 9 }, (_, i) => {
		const a = (-70 + i * 17.5) * (Math.PI / 180);
		return `<path d="M450 680 L${450 + Math.sin(a) * 300} ${680 - Math.cos(a) * 330}" stroke="${c.goldDeep}" stroke-width="5"/>`;
	}).join('');
	return {
		width,
		height,
		placeholder: c.chalkLo,
		body: `<rect width="${width}" height="${height}" fill="${c.chalkLo}"/>
<path d="M450 690 C 170 640 120 380 250 250 C 350 150 550 150 650 250 C 780 380 730 640 450 690 Z" fill="${c.goldHi}" stroke="${c.goldDeep}" stroke-width="6"/>
${ribs}<rect x="400" y="670" width="100" height="60" rx="10" fill="${c.goldDeep}"/>`,
	};
}

function ticket(): Picture {
	const [width, height] = [750, 1000];
	return {
		width,
		height,
		placeholder: c.ultraHi,
		body: `<rect width="${width}" height="${height}" fill="${c.ultraHi}"/>
<rect x="140" y="160" width="470" height="680" fill="${c.chalk}" transform="rotate(-6 375 500)"/>
<g transform="rotate(-6 375 500)">${[260, 320, 380, 440, 600, 660].map((y) => `<rect x="200" y="${y}" width="${y > 500 ? 200 : 340}" height="18" fill="${c.chalkLo}"/>`).join('')}
<line x1="160" y1="520" x2="590" y2="520" stroke="${c.ink}" stroke-dasharray="12 10" stroke-width="3"/>
<rect x="430" y="590" width="110" height="110" fill="none" stroke="${c.cinn}" stroke-width="8" transform="rotate(8 485 645)"/>
<rect x="455" y="615" width="60" height="60" fill="${c.cinn}" transform="rotate(8 485 645)"/></g>`,
	};
}

function windowScene(): Picture {
	const [width, height] = [1200, 900];
	return {
		width,
		height,
		placeholder: c.goldDeep,
		body: `<rect width="${width}" height="${height}" fill="${c.goldDeep}"/>
<rect x="150" y="110" width="900" height="680" fill="${c.goldHi}"/>
<rect x="150" y="480" width="900" height="310" fill="${c.ultra}"/>
${[520, 580, 650, 720].map((y) => `<svg x="150" y="0" width="900" height="${height}">${wave(y, 8, 900, 110, c.gilt, 2)}</svg>`).join('')}
<circle cx="820" cy="300" r="70" fill="${c.chalk}" opacity=".7"/>
<rect x="585" y="110" width="30" height="680" fill="${c.ink}"/><rect x="150" y="430" width="900" height="26" fill="${c.ink}"/>
<rect x="130" y="90" width="940" height="720" fill="none" stroke="${c.ink}" stroke-width="40"/>`,
	};
}

function sign(): Picture {
	const [width, height] = [120, 120];
	return {
		width,
		height,
		placeholder: c.ultra,
		body: `<circle cx="60" cy="60" r="56" fill="${c.ultra}"/>${wave(66, 8, 120, 40, c.gilt, 6)}<rect x="56" y="14" width="8" height="40" fill="${c.gilt}"/>`,
	};
}

function lines(): Picture {
	const [width, height] = [2000, 900];
	const rng = createRng('lines');
	const column = (x: number, even: boolean) =>
		Array.from({ length: 11 }, (_, i) => {
			const y = 120 + i * 62;
			const full = 760;
			const w = i === 10 ? full * 0.4 : even ? full : full - 40 - rng() * 220;
			const gaps = even
				? ''
				: `<rect x="${x + w * (0.3 + rng() * 0.4)}" y="${y}" width="${10 + rng() * 26}" height="30" fill="${c.chalk}"/>`;
			return `<rect x="${x}" y="${y}" width="${w}" height="30" rx="3" fill="${even ? c.ultra : c.goldDeep}" opacity="${even ? 0.85 : 0.75}"/>${gaps}`;
		}).join('');
	return {
		width,
		height,
		placeholder: c.chalkLo,
		body: `<rect width="${width}" height="${height}" fill="${c.chalk}"/>
<rect x="60" y="60" width="880" height="780" fill="none" stroke="${c.goldDeep}" stroke-width="2"/>
<rect x="1060" y="60" width="880" height="780" fill="none" stroke="${c.goldDeep}" stroke-width="2"/>
<line x1="880" y1="90" x2="880" y2="810" stroke="${c.cinn}" stroke-dasharray="8 8" stroke-width="3"/>
<line x1="1880" y1="90" x2="1880" y2="810" stroke="${c.cinn}" stroke-dasharray="8 8" stroke-width="3"/>
${column(120, false)}${column(1120, true)}`,
	};
}

const pictures: Record<string, () => Picture> = {
	sea,
	wave: waveScene,
	back,
	gulls,
	reeds,
	shell,
	ticket,
	window: windowScene,
	sign,
	lines,
};

/**
 * 生成全部占位图，返回给渲染器用的媒体信息与地址解析。
 * 正文里写 `/media/<名字>/<名字>.svg`，解析到样张目录下的 `/prose-media/<名字>.svg`。
 */
export async function writeMedia() {
	const dir = join(outDir, 'prose-media');
	await mkdir(dir, { recursive: true });
	const media = new Map<string, MediaInfo>();
	const placeholders = new Map<string, string>();
	for (const [name, draw] of Object.entries(pictures)) {
		const picture = draw();
		await writeFile(join(dir, `${name}.svg`), svg(picture));
		const path = `/media/${name}/${name}.svg`;
		media.set(path, { width: picture.width, height: picture.height });
		placeholders.set(path, picture.placeholder);
	}
	// 宽高由渲染器从 media 里取，这里只换地址、补占位色。
	const resolveImage = (path: string): ResolvedImage => {
		const name = /^\/media\/([^/]+)\//.exec(path)?.[1] ?? '';
		const placeholder = placeholders.get(path);
		return { src: `/prose-media/${name}.svg`, ...(placeholder ? { placeholder } : {}) };
	};
	return { media, resolveImage };
}
