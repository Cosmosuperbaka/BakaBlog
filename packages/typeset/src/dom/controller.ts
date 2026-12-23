import { cacheKey, type MeasureCache } from '../metrics.ts';
import type { Mode, Parameters, Plan, PrepareOptions } from '../model.ts';
import {
	measuredUnits,
	type PreparedParagraph,
	planParagraph,
	prepareParagraph,
} from '../planner.ts';
import type { Layout, TextSpan } from './layout.ts';
import {
	type Align,
	alignOf,
	beside,
	contentWidth,
	type Frame,
	frame,
	modeOf,
	readSource,
	type SkipReason,
	type Source,
	startEdge,
} from './read.ts';
import { type Root, watch } from './watch.ts';
import { write } from './write.ts';

export interface TypesetterOptions {
	/** 段落没有用 data-typeset 指定时的排法，默认两端对齐。可以按元素分别决定。 */
	mode?: Mode | ((element: HTMLElement) => Mode);
	parameters?: Partial<Parameters>;
	/** 西文断词，返回词内可断处的下标。省略时只认软连字符。 */
	hyphenate?: PrepareOptions['hyphenate'];
	/** 当成整块、不拆开的行内元素，例如公式的外层。图片、注音、表单控件与行内块不必列出。 */
	atoms?: string;
}
export interface Inspection {
	/** set 已接管；skipped 结构不适用，原因见 reason；waiting 选区还在段内，等选区离开。 */
	status: 'set' | 'skipped' | 'waiting';
	reason?: SkipReason;
	plan?: Plan;
	/** 写回后实测各行右缘与规划相差最多的像素。 */
	error?: number;
	/** 为消除误差重写了几次。 */
	rounds?: number;
}
export interface Typesetter {
	/** 立刻排好这些段落。已经排过的先还原再重读，内容改过也用它。 */
	typeset(elements: Iterable<HTMLElement>): void;
	/** 还原成引擎动手之前的样子。 */
	reset(elements: Iterable<HTMLElement>): void;
	/** 跟踪范围内符合选择器的段落：先排视口附近，换宽、增删、字体到齐后自动重排。 */
	watch(root: Root, selector: string): () => void;
	inspect(element: HTMLElement): Inspection | undefined;
}

interface State {
	width: number;
	reason?: SkipReason;
	source?: Source;
	frame?: Frame;
	/** 段首浮动旁边逐行实测的起点。 */
	starts?: number[];
	align?: Align;
	mode?: Mode;
	prepared?: PreparedParagraph;
	/** 准备时的字体批次，字体变过以后要重新准备。 */
	epoch?: number;
	plan?: Plan;
	corrections?: number[];
	written?: ReturnType<typeof write>;
	error?: number;
	rounds: number;
}

/** 右缘差到这个程度才值得重写；再小肉眼看不出。 */
const visible = 0.2;
/** 差出半个字就不是量宽的误差，是旁边有引擎不知道的东西。宁可还原，也不让文字冒出版心。 */
const broken = 0.5;

function selected(element: HTMLElement) {
	const root = element.getRootNode() as ShadowRoot & { getSelection?(): Selection | null };
	const selection = root.getSelection?.() ?? element.ownerDocument.getSelection();
	return (
		!!selection &&
		!selection.isCollapsed &&
		(element.contains(selection.anchorNode) ||
			element.contains(selection.focusNode) ||
			selection.containsNode(element, true))
	);
}

export function controller(options: TypesetterOptions, layout: Layout): Typesetter {
	let measureCache: MeasureCache = new Map();
	/** 已经按真实版面复核过的字宽。 */
	let verified = new Set<string>();
	let epoch = 0;
	const states = new WeakMap<HTMLElement, State>();
	const waiting = new Map<HTMLElement, ((element: HTMLElement) => void) | undefined>();

	function release() {
		const manual: HTMLElement[] = [];
		for (const [element, retry] of waiting) {
			if (selected(element)) continue;
			cancel(element);
			if (retry) retry(element);
			else manual.push(element);
		}
		if (manual.length) batch(manual);
	}
	function cancel(element: HTMLElement) {
		if (waiting.delete(element) && !waiting.size)
			document.removeEventListener('selectionchange', release);
	}
	function restore(state: State | undefined) {
		state?.written?.undo();
		if (state) delete state.written;
	}
	function reset(elements: Iterable<HTMLElement>) {
		for (const element of elements) {
			cancel(element);
			restore(states.get(element));
			states.delete(element);
		}
	}
	function prepare(state: State) {
		state.epoch = epoch;
		state.prepared = prepareParagraph(state.source?.fragments ?? [], {
			measureCache,
			...(options.parameters && { parameters: options.parameters }),
			...(options.hyphenate && { hyphenate: options.hyphenate }),
		});
	}
	function plan(state: State, keep?: Plan) {
		const { prepared, frame, mode } = state;
		if (!prepared || !frame || !mode) return;
		state.plan = planParagraph(
			prepared,
			{ widths: frame.widths, mode },
			keep && state.corrections ? { keep, corrections: state.corrections } : {},
		);
	}
	function put(element: HTMLElement, state: State, generation: string) {
		if (state.plan && state.source)
			state.written = write(element, state.plan, state.source.nodes, generation);
	}

	/** 内容盒左缘与显示比例。祖先正在做缩放动画时，量到的距离要按比例折回。 */
	function origin(element: HTMLElement) {
		const box = layout.box(element);
		const scale = element.offsetWidth ? box.width / element.offsetWidth : 1;
		const ratio = Math.abs(scale - 1) < 0.01 || !scale ? 1 : scale;
		return { left: box.left + startEdge(layout.style(element)) * ratio, ratio };
	}
	const tolerance = (element: HTMLElement) =>
		Number.parseFloat(layout.style(element).fontSize) * broken;
	/** 各行实际右缘减去规划右缘，只量引擎折的行。 */
	function errors(element: HTMLElement, state: State) {
		const { written, plan, frame, align } = state;
		if (!written || !plan || !frame) return [];
		const result = plan.lines.map(() => 0);
		const { left, ratio } = origin(element);
		for (const { line, marker } of written.breaks) {
			const row = plan.lines[line];
			if (!row) continue;
			const at = Math.min(line, frame.starts.length - 1),
				spare = (frame.widths[at] ?? 0) - row.used,
				start =
					(frame.starts[at] ?? 0) + spare * { start: 0, center: 0.5, end: 1 }[align ?? 'start'];
			const end = (layout.lineEnd(marker) - left) / ratio - start;
			const error = end - row.used - (row.hyphen ? row.hyphen.outdent : row.outdent);
			// 居中、靠右时浏览器自己会摆正每一行，差一点不必管。
			const slight = align !== 'start' && Math.abs(error) <= tolerance(element);
			if (Number.isFinite(error) && !slight) result[line] = error;
		}
		return result;
	}
	const worst = (values: readonly number[]) =>
		values.reduce((most, value) => Math.max(most, Math.abs(value)), 0);
	const hopeless = (element: HTMLElement, state: State) => (state.error ?? 0) > tolerance(element);

	/**
	 * 行内代码之类会让某一行更高，浮动旁边就可能多一行或少一行。那一行的误差正好是浮动的
	 * 宽度，照实改过来重排。看不出是这个原因就返回 false。
	 */
	function reframe(element: HTMLElement, state: State, values: readonly number[]) {
		const { starts, width } = state,
			edge = Math.max(0, ...(starts?.slice(1) ?? [])),
			limit = tolerance(element);
		if (!starts || !edge) return false;
		for (const [line, value] of values.entries()) {
			if (Math.abs(value) <= limit) continue;
			const actual = (starts[line] ?? 0) + value;
			if (Math.abs(actual - edge) <= limit) starts[line] = edge;
			else if (line && Math.abs(actual) <= limit) starts[line] = 0;
			else return false;
		}
		const next = frame(layout.style(element), width, starts);
		if (next) state.frame = next;
		return !!next;
	}

	/**
	 * 把这些段落里还没复核过的词与字按真实版面量一遍，有出入就改正缓存，返回用到了它们的段落。
	 * 段落此时都已还原。
	 */
	function learn(items: readonly { element: HTMLElement; state: State }[]) {
		const spans: (TextSpan & { key: string; text: string; extra: number; scale: number })[] = [];
		const uses = items.map(({ element, state }) => {
			const ids: string[] = [];
			const scale = element.offsetWidth ? layout.box(element).width / element.offsetWidth : 1;
			for (const { text, style, start } of state.prepared ? measuredUnits(state.prepared) : []) {
				const key = cacheKey(style),
					id = `${key}/${text}`,
					node = state.source?.nodes[start.fragment],
					end = start.offset + text.length;
				ids.push(id);
				if (verified.has(id) || !(node instanceof Text) || end > node.length) continue;
				verified.add(id);
				const extra = (style.tracking ?? 0) * [...text].length;
				spans.push({ node, start: start.offset, end, key, text, extra, scale: scale || 1 });
			}
			return { state, ids };
		});
		const classes = items.map(({ element }) => element.getAttribute('class'));
		for (const { element } of items) element.classList.add('bt-set');
		const widths = layout.textWidths(spans);
		items.forEach(({ element }, i) => {
			const value = classes[i];
			if (typeof value === 'string') element.setAttribute('class', value);
			else element.removeAttribute('class');
		});
		const changed = new Set<string>();
		spans.forEach(({ key, text, extra, scale }, i) => {
			const width = (widths[i] ?? 0) / scale - extra,
				known = measureCache.get(key)?.get(text);
			if (known === undefined || !(width > 0) || Math.abs(width - known) < 0.02) return;
			measureCache.get(key)?.set(text, width);
			changed.add(`${key}/${text}`);
		});
		return new Set(
			uses.filter(({ ids }) => ids.some((id) => changed.has(id))).map(({ state }) => state),
		);
	}

	function batch(
		elements: Iterable<HTMLElement>,
		generation = 'manual',
		retry?: (element: HTMLElement) => void,
	) {
		const ready: HTMLElement[] = [];
		for (const element of new Set(elements)) {
			if (selected(element)) {
				if (!waiting.size) document.addEventListener('selectionchange', release);
				waiting.set(element, retry);
				continue;
			}
			cancel(element);
			ready.push(element);
		}
		if (!retry) reset(ready);
		// 先读完再写，写完再量：一批段落只触发两次重排。
		const pending: { element: HTMLElement; state: State; style: CSSStyleDeclaration }[] = [];
		const stale: (State | undefined)[] = [];
		for (const element of ready) {
			const previous = states.get(element);
			const style = layout.style(element);
			const width = contentWidth(style);
			if (previous?.width === width && (previous.reason || element.dataset.bt === generation))
				continue;
			const state: State = { width, rounds: 0 };
			stale.push(previous);
			states.set(element, state);
			if (!element.isConnected || !(width > 0)) {
				state.reason = 'narrow';
				continue;
			}
			const source = previous?.source ?? readSource(element, style, layout, options.atoms);
			if (typeof source === 'string') {
				state.reason = source;
				continue;
			}
			state.source = source;
			if (previous?.prepared && previous.epoch === epoch) {
				state.prepared = previous.prepared;
				state.epoch = epoch;
			}
			pending.push({ element, state, style });
		}
		// 旧的一版先撤掉再探测：等着重排的段落由过期样式管着，换行标记在里面不显示。
		for (const state of stale) restore(state);
		const floating = pending.flatMap(({ element, state, style }) => {
			const float = state.source?.float;
			return float ? [{ element, state, float, count: beside(layout, style, float) }] : [];
		});
		if (floating.length)
			layout.lineStarts(floating).forEach((lefts, i) => {
				const { element, state } = floating[i] as (typeof floating)[number];
				const { left, ratio } = origin(element);
				state.starts = lefts.map((value) => (value - left) / ratio);
			});
		const active: { element: HTMLElement; state: State }[] = [];
		for (const { element, state, style } of pending) {
			const size = frame(style, state.width, state.starts);
			if (!size) {
				state.reason = 'narrow';
				continue;
			}
			state.frame = size;
			state.align = alignOf(style);
			state.mode =
				modeOf(element) ??
				(typeof options.mode === 'function' ? options.mode(element) : (options.mode ?? 'justify'));
			// 居中、靠右的段落两端对齐没有意义。
			if (state.align !== 'start' && state.mode === 'justify') state.mode = 'ragged';
			if (!state.prepared) prepare(state);
			plan(state);
			active.push({ element, state });
		}
		for (const { element, state } of active) put(element, state, generation);

		let wrong = active;
		for (let round = 0; round < 3 && wrong.length; round++) {
			const measured = wrong.map(({ element, state }) => {
				const values = errors(element, state);
				state.error = worst(values);
				return { element, state, values };
			});
			const failing = measured.filter(({ state }) => (state.error ?? 0) > visible);
			for (const { state } of failing) {
				restore(state);
				state.rounds++;
			}
			// 先认为是字宽不准：改对缓存，断行也重新算。仍有出入时只补偿这几行。
			const learned = !round && failing.length ? learn(failing) : undefined;
			for (const { element, state, values } of failing) {
				if (learned?.has(state)) {
					prepare(state);
					plan(state);
				} else if (hopeless(element, state)) {
					if (reframe(element, state, values)) plan(state);
					else state.reason = 'mismatch';
				} else {
					state.corrections = values.map((value, line) => (state.corrections?.[line] ?? 0) + value);
					plan(state, state.plan);
				}
			}
			wrong = failing.filter(({ state }) => !state.reason);
			for (const { element, state } of wrong) put(element, state, generation);
		}
		for (const { element, state } of wrong) state.error = worst(errors(element, state));
		for (const { element, state } of wrong) {
			if (!hopeless(element, state)) continue;
			restore(state);
			state.reason = 'mismatch';
		}
	}

	return {
		typeset: (elements) => batch(elements),
		reset,
		watch: (root, selector) =>
			watch(root, selector, {
				batch,
				reset,
				width: (element) => states.get(element)?.width,
				forget(families) {
					const used = [...measureCache.keys()].some((key) =>
						families.some((family) => key.includes(family)),
					);
					if (!used) return false;
					measureCache = new Map();
					verified = new Set();
					layout.forget();
					epoch++;
					return true;
				},
			}),
		inspect(element) {
			if (waiting.has(element)) return { status: 'waiting' };
			const state = states.get(element);
			if (!state) return;
			if (state.reason) return { status: 'skipped', reason: state.reason };
			return {
				status: 'set',
				rounds: state.rounds,
				...(state.plan && { plan: state.plan }),
				...(state.error !== undefined && { error: state.error }),
			};
		},
	};
}
