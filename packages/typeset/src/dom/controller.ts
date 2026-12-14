import type { Parameters } from '../model.ts';
import { type PreparedParagraph, planParagraph, prepareParagraph } from '../planner.ts';
import type { Layout } from './layout.ts';
import { contentWidth, type Fonts, geometry, readSource, type Source } from './read.ts';
import { type Root, watch } from './watch.ts';
import { edits, write } from './write.ts';

export interface TypesetterOptions {
	fonts: Fonts;
	/** 同族各档共用字宽表，自检只加载当前使用的字重。 */
	probeWeights?: Readonly<Record<string, number>>;
	parameters?: Partial<Parameters>;
}

export interface Typesetter {
	readonly supported: boolean;
	typeset(elements: Iterable<HTMLElement>): void;
	reset(elements: Iterable<HTMLElement>): void;
	watch(root: Root, selector: string): () => void;
}

interface State {
	source: Source;
	prepared: PreparedParagraph;
	width: number;
	undo?: () => void;
}

function selected(element: HTMLElement) {
	const root = element.getRootNode() as ShadowRoot & { getSelection?(): Selection | null };
	const selection = root.getSelection?.() ?? element.ownerDocument.getSelection();
	return (
		selection &&
		!selection.isCollapsed &&
		(element.contains(selection.anchorNode) ||
			element.contains(selection.focusNode) ||
			selection.containsNode(element, true))
	);
}

export function controller(
	options: TypesetterOptions,
	layout: Layout,
	capabilities: {
		supported: boolean;
		full: ReadonlySet<string>;
		paired?: ReadonlySet<string>;
		justify: boolean;
		manual?: boolean;
		spaceCut: boolean;
	},
): Typesetter {
	const noop = () => {};
	if (!capabilities.supported)
		return { supported: false, typeset: noop, reset: noop, watch: () => noop };
	const supportedFonts = capabilities.full;
	// 无汉字均排能力时尽量用已有挤压量排满，剩余空白留在行尾。
	const parameters =
		capabilities.justify || capabilities.manual
			? options.parameters
			: {
					...options.parameters,
					allowStretch: false,
					stretch: Math.max(512000, options.parameters?.stretch ?? 0),
				};
	const measureCache = new Map<string, Map<string, number>>();
	const cache = new WeakMap<HTMLElement, State>();
	const pending = new Map<HTMLElement, ((element: HTMLElement) => void) | undefined>();
	function release() {
		const manual: HTMLElement[] = [];
		for (const [element, retry] of pending) {
			if (selected(element)) continue;
			cancel(element);
			if (retry) retry(element);
			else manual.push(element);
		}
		if (manual.length) batch(manual);
	}
	function cancel(element: HTMLElement) {
		if (pending.delete(element) && !pending.size)
			document.removeEventListener('selectionchange', release);
	}
	function reset(elements: Iterable<HTMLElement>) {
		for (const element of elements) {
			cancel(element);
			cache.get(element)?.undo?.();
			cache.delete(element);
			delete element.dataset.btFailed;
		}
	}
	function batch(
		elements: Iterable<HTMLElement>,
		generation = 'manual',
		retry?: (element: HTMLElement) => void,
	) {
		const discard: HTMLElement[] = [];
		const reads = [...new Set(elements)].flatMap((element) => {
			if (selected(element)) {
				if (!pending.size) document.addEventListener('selectionchange', release);
				pending.set(element, retry);
				return [];
			}
			cancel(element);
			const previous = cache.get(element);
			const style = layout.style(element);
			const width = contentWidth(layout, element, style);
			if (previous?.width === width && (!previous.undo || element.dataset.bt === generation))
				return [];
			const source =
				element.isConnected &&
				width > 0 &&
				Number.isFinite(width) &&
				(previous?.source ??
					readSource(element, style, layout, options.fonts, supportedFonts, capabilities.paired));
			const size = source && geometry(layout, style, width, source.float);
			if (!size || !source) {
				if (previous) discard.push(element);
				return [];
			}
			return [{ element, previous, source, width, ...size }];
		});
		const plans = reads.map(({ element, previous, source, width, widths, leading }) => {
			const prepared =
				previous?.prepared ??
				prepareParagraph(source.fragments, {
					measureCache,
					...(parameters && { parameters }),
					...(source.wordEnds && { wordEnds: source.wordEnds }),
				});
			const plan = planParagraph(prepared, { widths, mode: source.mode });
			const state: State = { source, prepared, width };
			const changes = edits(
				plan,
				capabilities.spaceCut,
				source.float ? widths.length - 1 : 0,
				capabilities.manual ? prepared : undefined,
			);
			return { element, state, plan, leading, changes };
		});
		reset(discard);
		for (const { element, state, plan, changes } of plans) {
			reset([element]);
			if (!changes) continue;
			state.undo = write(
				element,
				plan,
				state.source.nodes,
				changes,
				generation,
				state.source.paired,
				capabilities.manual,
			);
			cache.set(element, state);
		}
		const failed = plans.filter(
			({ element, state, plan, leading }) =>
				state.undo && !layout.check(element, plan, leading, state.source.float, state.source.atoms),
		);
		for (const { element, state } of failed) {
			state.undo?.();
			delete state.undo;
			element.dataset.btFailed = '';
		}
	}
	return {
		supported: true,
		typeset: batch,
		reset,
		watch: (root, selector) =>
			watch(root, selector, batch, reset, (element) => cache.get(element)?.width),
	};
}
