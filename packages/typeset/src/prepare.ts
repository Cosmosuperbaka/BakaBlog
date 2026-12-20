/** biome-ignore-all lint/style/noNonNullAssertion: 列下标由同一次切分或已检查的区间给出。 */
import { advanceOf } from './font.ts';
import { hasSegmenter, visitGraphemes } from './grapheme.ts';
import {
	defaults,
	type Fragment,
	type Position,
	type PrepareOptions,
	type TextFragment,
} from './model.ts';
import * as punct from './punctuation.ts';

export const K = {
	word: 0,
	han: 1,
	open: 2,
	close: 3,
	pause: 4,
	stop: 5,
	dot: 6,
	pair: 7,
	connector: 8,
	symbol: 9,
	atom: 10,
	nbsp: 11,
	emoji: 12,
} as const;
const wide =
	/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u3000-\u30ff\uff01-\uff60]/u;
const ideograph = /[\p{L}\p{N}]/u;
const latin = /^\p{Script=Latin}/u;
const digit = /^\p{Nd}/u;
const currency = /^\p{Sc}/u;
const ambiguous = (s: string) => s.length === 1 && punct.FULL_WIDTH_BY_FEATURE.includes(s);

function classify(s: string, full = false) {
	const cp = s.codePointAt(0) ?? 0;
	if (cp < 128) return K.word;
	if (cp >= 0x4e00 && cp <= 0x9fff) return K.han;
	const first = String.fromCodePoint(cp);
	if (!full && ambiguous(first)) return K.word;
	if (punct.OPENING.includes(first)) return K.open;
	if (punct.CLOSING.includes(first)) return K.close;
	if (punct.PAUSE.includes(first)) return K.pause;
	if (punct.STOP.includes(first)) return K.stop;
	if (punct.MIDDLE_DOT.includes(first)) return K.dot;
	if (punct.UNBREAKABLE_PAIR.includes(first)) return K.pair;
	if (punct.CONNECTOR.includes(first)) return K.connector;
	if (wide.test(first)) return ideograph.test(first) ? K.han : K.symbol;
	if (s === '\u00a0') return K.nbsp;
	if (/[\p{Extended_Pictographic}\p{Regional_Indicator}]/u.test(s)) return K.emoji;
	return K.word;
}

/** 按列存储，一个下标对应一个可见字素或原子盒；间距和控制符属于右侧字素之前的接缝。 */
export class Section {
	text: string[] = [];
	kind: number[] = [];
	style: (TextFragment | undefined)[] = [];
	at: number[] = [];
	end: number[] = [];
	cut: number[] = [];
	width: number[] = [];
	before: number[] = [];
	after: number[] = [];
	leftBarrier: boolean[] = [];
	rightBarrier: boolean[] = [];
	space: number[] = [];
	spaceEnd: number[] = [];
	spaceStyle: (TextFragment | undefined)[] = [];
	control: string[] = [];
	attached: boolean[] = [];
	full: boolean[] = [];
	rule: string[] = [];
	wordLike: boolean[] = [];
	shaped: (MeasuredRun | undefined)[] = [];
	begin = 0;
	limit = 0;
	hard = false;
}
interface MeasuredRun {
	start: number;
	end: number;
	unit: number;
	measure: (s: number, e: number) => number;
}
export function position(offsets: readonly number[], index: number): Position {
	let lo = 0,
		hi = offsets.length - 1;
	while (lo < hi) {
		const mid = (lo + hi + 1) >>> 1;
		if (offsets[mid]! <= index) lo = mid;
		else hi = mid - 1;
	}
	return { fragment: lo, offset: index - offsets[lo]! };
}
function widths(cache: NonNullable<PrepareOptions['measureCache']>) {
	const advances = new Map<TextFragment['font'], Map<string, number>>();
	function table(s: string, style: TextFragment) {
		let memo = advances.get(style.font);
		if (!memo) {
			memo = new Map();
			advances.set(style.font, memo);
		}
		let em = memo.get(s);
		if (em === undefined) {
			em = 0;
			for (const ch of s) {
				let w: number | undefined;
				for (const t of style.font.tables) {
					w = advanceOf(t, ch.codePointAt(0)!);
					if (w !== undefined) break;
				}
				em += w ?? NaN;
			}
			memo.set(s, em);
		}
		return em * style.size;
	}
	function measure(s: string, style: TextFragment) {
		const id = `${style.size}/${style.font.id}`;
		let map = cache.get(id);
		if (!map) {
			map = new Map();
			cache.set(id, map);
		}
		let value = map.get(s);
		if (value === undefined) {
			value = style.font.measure(s, style.size);
			map.set(s, value);
		}
		return value;
	}
	return { table, measure };
}
type Metrics = ReturnType<typeof widths>;

function quotes(a: Section, distance: (from: number, to: number) => number) {
	const n = a.text.length,
		previous = new Int32Array(n),
		next = new Int32Array(n);
	const pairs = new Int32Array(n).fill(-1),
		single: number[] = [],
		double: number[] = [];
	let neighbor = -1;
	for (let i = 0; i < n; i++) {
		if (a.kind[i] === K.atom) {
			neighbor = -1;
			single.length = 0;
			double.length = 0;
		}
		previous[i] = neighbor;
		const ch = a.text[i]!;
		if (!ambiguous(ch)) {
			neighbor = i;
			continue;
		}
		const style = a.style[i];
		if (!style?.fullWidth || style.code || ch === '—') continue;
		if (
			ch === '’' &&
			latin.test(a.text[i - 1] ?? '') &&
			latin.test(a.text[i + 1] ?? '') &&
			a.space[i] === -1 &&
			a.space[i + 1] === -1 &&
			!a.control[i] &&
			!a.control[i + 1]
		)
			continue;
		const stack = ch === '‘' || ch === '’' ? single : double;
		if (ch === '‘' || ch === '“') stack.push(i);
		else {
			const left = stack.pop();
			if (left !== undefined) {
				pairs[i] = left;
				pairs[left] = i;
			}
		}
	}
	neighbor = -1;
	const chinese = (i: number) => i >= 0 && a.kind[i]! >= K.han && a.kind[i]! <= K.symbol;
	for (let i = n - 1; i >= 0; i--) {
		if (a.kind[i] === K.atom) neighbor = -1;
		next[i] = neighbor;
		if (!ambiguous(a.text[i]!)) neighbor = i;
	}
	for (let i = 0; i < n; i++) {
		const ch = a.text[i]!;
		if (!ambiguous(ch) || !a.style[i]?.fullWidth || a.style[i]?.code) continue;
		if (
			ch === '’' &&
			latin.test(a.text[i - 1] ?? '') &&
			latin.test(a.text[i + 1] ?? '') &&
			a.space[i] === -1 &&
			a.space[i + 1] === -1 &&
			!a.control[i] &&
			!a.control[i + 1]
		)
			continue;
		const pair = pairs[i]!,
			lo = Math.min(i, pair),
			hi = Math.max(i, pair);
		const left = previous[i]!,
			right = next[i]!;
		const dl = left < 0 ? Infinity : distance(a.end[left]!, a.at[i]!),
			dr = right < 0 ? Infinity : distance(a.end[i]!, a.at[right]!);
		// 连用的破折号要一起换宽度，只看整串两侧有没有中文，不比较远近。
		const inChinese =
			ch === '—'
				? chinese(left) || chinese(right)
				: pair < 0
					? (dl <= dr && chinese(left)) || (dr <= dl && chinese(right))
					: next[lo]! >= 0 && next[lo]! < hi && (chinese(next[lo]!) || chinese(previous[hi]!));
		if (inChinese) {
			a.kind[i] = classify(ch, true);
			a.full[i] = true;
		}
	}
}
export function joined(a: Section, i: number) {
	return (
		i > 0 &&
		a.space[i] === -1 &&
		!a.control[i]?.includes('\u200b') &&
		!a.leftBarrier[i] &&
		!a.rightBarrier[i - 1]
	);
}
function measureWords(a: Section, m: Metrics) {
	for (let i = 0; i < a.text.length; ) {
		const style = a.style[i];
		if (!style) {
			i++;
			continue;
		}
		let end = i + 1;
		if (a.kind[i] === K.word) {
			while (end < a.text.length && joined(a, end) && a.kind[end] === K.word) end++;
		}
		for (let s = i; s < end; ) {
			const font = a.style[s]!;
			let e = s + 1;
			while (
				e < end &&
				a.rule[e] !== '分隔符' &&
				a.style[e]!.font.id === font.font.id &&
				a.style[e]!.size === font.size
			)
				e++;
			let w = 0;
			for (let j = s; j < e; j++) {
				a.width[j] = a.full[j] ? font.size : m.table(a.text[j]!, font);
				w += a.width[j]!;
			}
			if (Number.isNaN(w)) {
				if (s + 1 === e) {
					w = m.measure(a.text[s]!, font);
					a.width[s] = w;
					s = e;
					continue;
				}
				const start = s,
					offsets = [0];
				for (let j = s; j < e; j++) offsets.push(offsets.at(-1)! + a.text[j]!.length);
				const word = a.text.slice(s, e).join('');
				const measure = (from: number, to: number) =>
					m.measure(word.slice(offsets[from - start], offsets[to - start]), font);
				w = measure(s, e);
				// 前缀和保留词段实测宽度；只有紧急拆词才另测子串。
				const unit = w / (e - s);
				const run = { start: s, end: e, unit, measure };
				for (let j = s; j < e; j++) {
					a.width[j] = unit;
					a.shaped[j] = run;
				}
			}
			s = e;
		}
		let letters = false;
		if (a.kind[i] === K.word) {
			for (let j = i; j < end && !letters; j++) letters = ideograph.test(a.text[j]!);
		}
		for (let j = i; j < end; j++) {
			a.wordLike[j] = letters;
		}
		i = end;
	}
}
function boundaries(a: Section) {
	let streak = 1;
	a.rule[0] = '';
	for (let i = 1; i < a.text.length; i++) {
		const left = a.text[i - 1]!,
			right = a.text[i]!,
			lk = a.kind[i - 1]!,
			rk = a.kind[i]!;
		// 带内边距或边框的接缝可以断开数字串。
		const continuous = joined(a, i);
		const samePair = continuous && lk === K.pair && left === right;
		let rule = '';
		if (a.attached[i]) rule = '附前原子';
		else if (lk === K.nbsp || rk === K.nbsp) rule = '不换行空格';
		else if (/[\u2060\ufeff]/u.test(a.control[i]!)) rule = '黏字符';
		else if (
			continuous &&
			((digit.test(left) && (digit.test(right) || punct.NUMBER_SUFFIX.includes(right))) ||
				((currency.test(left) ||
					punct.NUMBER_SIGN.includes(left) ||
					(punct.NUMBER_SEPARATOR.includes(left) &&
						digit.test(a.text[i - 2] ?? '') &&
						joined(a, i - 1))) &&
					digit.test(right)))
		)
			rule = '数字组合';
		else if (lk === K.open || punct.ASCII_NO_END.includes(left)) rule = '避尾';
		else if (
			rk === K.close ||
			rk === K.pause ||
			rk === K.stop ||
			rk === K.dot ||
			rk === K.connector ||
			punct.ASCII_NO_START.includes(right)
		)
			rule = '避头';
		else if (samePair && streak % 2 === 1) rule = '成对标点';
		else if (continuous && lk === K.word && rk === K.word) {
			if (
				right === '/' &&
				((left === ':' && a.text[i + 1] === '/' && joined(a, i + 1)) ||
					(left === '/' && a.text[i - 2] === ':' && joined(a, i - 1)))
			)
				rule = '协议分隔';
			else rule = punct.WORD_BREAK_AFTER.includes(left) ? '分隔符' : '紧急拆词';
		} else if (rk === K.pair) rule = '破折省略避头';
		else if (digit.test(left) && rk === K.han) rule = '数字接汉字';
		a.rule[i] = rule;
		streak = samePair ? streak + 1 : 1;
	}
	a.rule[a.text.length] = '';
}
export function readParagraph(fragments: readonly Fragment[], options: PrepareOptions) {
	if (!options.segmenter && !hasSegmenter())
		throw new Error('中文排版需要 Intl.Segmenter 或注入字素切分器');
	const offsets = [0],
		sections: Section[] = [];
	const metrics = widths(options.measureCache ?? new Map());
	// 已有内容的祖先占栈底 [0, assigned)，其余开始边仍各自等待首个字素或原有换行。
	const openEdges: { at: number; width: number; barrier: boolean }[] = [];
	let assigned = 0;
	const transparent = [0];
	for (const f of fragments) {
		offsets.push(offsets.at(-1)! + (f.kind === 'text' ? f.text.length : 1));
		transparent.push(transparent.at(-1)! + Number(f.kind === 'edge' && !f.width && !f.barrier));
	}
	// 空的透明元素只有源坐标，不改变孤引号到左右文字的距离。
	const distance = (from: number, to: number) =>
		to -
		from -
		(transparent[position(offsets, to).fragment]! - transparent[position(offsets, from).fragment]!);
	let a = new Section(),
		edge = 0,
		edgeAt = -1,
		barrier = false,
		space = -1,
		spaceEnd = -1,
		spaceStyle: TextFragment | undefined,
		control = '';
	const reset = () => {
		edge = 0;
		edgeAt = -1;
		barrier = false;
		space = -1;
		spaceEnd = -1;
		spaceStyle = undefined;
		control = '';
	};
	function assignStarts() {
		while (assigned < openEdges.length) {
			const frame = openEdges[assigned++]!;
			if (edgeAt < 0) edgeAt = frame.at;
			edge += frame.width;
			barrier ||= frame.barrier;
		}
	}
	function append(width: number, blocked: boolean) {
		const last = a.after.length - 1;
		a.after[last]! += width;
		a.rightBarrier[last] ||= blocked;
	}
	function glyph(
		text: string,
		at: number,
		end: number,
		kind: number,
		style: TextFragment | undefined,
		width = 0,
		attached = false,
	) {
		if (assigned < openEdges.length) assignStarts();
		a.text.push(text);
		a.at.push(at);
		a.end.push(end);
		a.kind.push(kind);
		a.style.push(style);
		a.width.push(width);
		a.before.push(edge);
		a.after.push(0);
		a.leftBarrier.push(barrier);
		a.rightBarrier.push(false);
		a.cut.push(edgeAt < 0 ? at : edgeAt);
		a.space.push(space);
		a.spaceEnd.push(spaceEnd);
		a.spaceStyle.push(spaceStyle);
		a.control.push(control);
		a.attached.push(attached);
		reset();
	}
	function finish(limit: number, hard: boolean) {
		a.limit = limit;
		a.hard = hard;
		// 空行也占用一次物理行宽；空元素的两边由这一行的零字素盒承载。
		assignStarts();
		if (a.after.length) append(edge, barrier);
		else glyph('\ufffc', a.begin, limit, K.atom, undefined);
		if (a.text.some(ambiguous)) quotes(a, distance);
		boundaries(a);
		measureWords(a, metrics);
		sections.push(a);
		a = new Section();
		a.begin = limit;
		reset();
	}
	function addEdge(item: Extract<Fragment, { kind: 'edge' }>, at: number, insideGlyph = false) {
		if (item.side === 'start') {
			openEdges.push({ at: insideGlyph ? -1 : at, width: item.width, barrier: item.barrier });
			return;
		}
		const frame = openEdges.pop();
		const empty = frame && openEdges.length >= assigned ? frame : undefined;
		assigned = Math.min(assigned, openEdges.length);
		if (insideGlyph) return;
		const width = (empty?.width ?? 0) + item.width;
		const blocked = !!empty?.barrier || item.barrier;
		if (a.after.length) append(width, blocked);
		else {
			edge += width;
			barrier ||= blocked;
		}
	}
	for (let f = 0; f < fragments.length; f++) {
		const item = fragments[f]!,
			at = offsets[f]!;
		if (item.kind === 'text') {
			// 先拼相邻文本节点再切字素，样式边界不会拆散代理对、组合符或表情。
			let last = f,
				value = item.text;
			const edges: { index: number; fragment: number }[] = [];
			for (let j = f + 1; j < fragments.length; j++) {
				const next = fragments[j]!;
				if (next.kind === 'text') {
					last = j;
					value += next.text;
				} else if (next.kind === 'edge' && !next.width && !next.barrier)
					edges.push({ index: value.length, fragment: j });
				else break;
			}
			let owner = f,
				consumed = 0;
			// 只有透明边可以落在字素内部，带宽度或屏障的边本身就是切分边界。
			function consumeEdges(index: number, apply: boolean) {
				while (
					consumed < edges.length &&
					edges[consumed]!.index <= index &&
					edges[consumed]!.fragment < last
				) {
					const marker = edges[consumed++]!.fragment;
					addEdge(
						fragments[marker] as Extract<Fragment, { kind: 'edge' }>,
						offsets[marker]!,
						!apply,
					);
				}
			}
			// 软连字符在切字素之前消去，但它仍占源文本的一个码元。
			const hidden: number[] = [];
			for (let i = value.indexOf('\u00ad'); i >= 0; i = value.indexOf('\u00ad', i + 1))
				hidden.push(i);
			let skipped = 0;
			visitGraphemes(
				hidden.length ? value.replaceAll('\u00ad', '') : value,
				options.segmenter,
				(s, clean) => {
					while (skipped < hidden.length && hidden[skipped] === clean + skipped) skipped++;
					const index = clean + skipped;
					consumeEdges(index, true);
					const pos = at + index + consumed;
					while (skipped < hidden.length && hidden[skipped]! < clean + s.length + skipped)
						skipped++;
					const rawEnd = clean + s.length + skipped;
					consumeEdges(rawEnd - 1, false);
					const stop = at + rawEnd + consumed;
					while (owner < last && offsets[owner + 1]! <= pos) owner++;
					const style = fragments[owner] as TextFragment;
					if (/^[ \t\r\n\f]+$/u.test(s)) {
						if (space < 0) {
							space = pos;
							spaceEnd = stop;
							spaceStyle = style;
						}
					} else if (s === '\u200b' || s === '\u2060' || s === '\ufeff') control += s;
					else glyph(s, pos, stop, classify(s), style);
				},
			);
			consumeEdges(value.length, true);
			f = last;
		} else if (item.kind === 'atom')
			glyph('\ufffc', at, at + 1, K.atom, undefined, item.width, !!item.attachPrevious);
		else if (item.kind === 'break') finish(at + 1, true);
		else addEdge(item, at);
	}
	finish(offsets.at(-1)!, false);
	const params = { ...defaults, ...options.parameters };
	const hints =
		options.wordEnds && new Set(options.wordEnds.map((p) => offsets[p.fragment]! + p.offset));
	return {
		fragments,
		offsets,
		sections,
		params,
		hints,
		metrics,
		em: options.em ?? fragments.find((f) => f.kind === 'text')?.size ?? 16,
	};
}
export type Paragraph = ReturnType<typeof readParagraph>;
