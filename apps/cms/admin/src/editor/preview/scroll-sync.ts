/**
 * 编辑区与预览的双向滚动跟随。谁是「带头的一侧」由用户最近一次指向、滚轮、触摸或键盘操作决定，
 * 只有带头一侧的滚动会推动另一侧；跟随的一侧逐帧靠近目标，它自己产生的滚动事件被忽略，
 * 两边就不会互相推来推去地抖。
 */
import type { EditorView } from '@codemirror/view';
import { type Anchor, approach, lineToOffset, normalizeAnchors, offsetToLine } from './sync.ts';

type Side = 'editor' | 'preview';

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export class ScrollSync {
	#driver: Side = 'editor';
	#anchors: Anchor[] | null = null;
	#frame = 0;
	#target = 0;
	#follower: HTMLElement | null = null;
	#cleanup: (() => void)[] = [];
	enabled = true;

	private readonly view: EditorView;
	private readonly preview: HTMLElement;
	private readonly article: () => HTMLElement | null;

	constructor(view: EditorView, preview: HTMLElement, article: () => HTMLElement | null) {
		this.view = view;
		this.preview = preview;
		this.article = article;
		const on = <K extends keyof HTMLElementEventMap>(
			el: HTMLElement,
			type: K,
			fn: (e: HTMLElementEventMap[K]) => void,
			options?: AddEventListenerOptions,
		) => {
			el.addEventListener(type, fn, options);
			this.#cleanup.push(() => el.removeEventListener(type, fn, options));
		};
		const lead = (side: Side) => () => {
			if (this.#driver !== side) this.#stop();
			this.#driver = side;
		};
		for (const [el, side] of [
			[view.scrollDOM, 'editor'],
			[preview, 'preview'],
		] as const) {
			for (const type of ['pointerdown', 'wheel', 'touchstart', 'keydown', 'focusin'] as const)
				on(el, type, lead(side), { passive: true });
			on(el, 'pointerenter', (e) => {
				if (e.pointerType === 'mouse') lead(side)();
			});
		}
		on(view.scrollDOM, 'scroll', () => this.#driver === 'editor' && this.#follow('preview'), {
			passive: true,
		});
		on(preview, 'scroll', () => this.#driver === 'preview' && this.#follow('editor'), {
			passive: true,
		});
	}

	/** 预览内容或尺寸变了：锚点要重新量。 */
	invalidate() {
		this.#anchors = null;
	}

	/** 按当前带头的一侧把另一侧对齐一次，用于预览刚更新或刚显示出来的时候。 */
	align() {
		this.invalidate();
		this.#follow(this.#driver === 'editor' ? 'preview' : 'editor', true);
	}

	#measure(): Anchor[] {
		if (this.#anchors) return this.#anchors;
		const box = this.preview.getBoundingClientRect();
		const scroll = this.preview.scrollTop;
		const raw: Anchor[] = [];
		const article = this.article();
		if (article) {
			for (const el of article.querySelectorAll<HTMLElement>('[data-line]')) {
				const line = Number(el.dataset.line);
				if (!Number.isFinite(line)) continue;
				raw.push({ line, top: el.getBoundingClientRect().top - box.top + scroll });
			}
		}
		this.#anchors = normalizeAnchors(raw, this.view.state.doc.lines, this.preview.scrollHeight);
		return this.#anchors;
	}

	/** 编辑区文档顶端相对滚动容器内容顶端的距离。 */
	#contentOffset() {
		const scroller = this.view.scrollDOM;
		return this.view.documentTop - scroller.getBoundingClientRect().top + scroller.scrollTop;
	}

	#editorLine(): number {
		const scroller = this.view.scrollDOM;
		const y = Math.max(0, scroller.scrollTop - this.#contentOffset());
		const block = this.view.lineBlockAtHeight(y);
		const line = this.view.state.doc.lineAt(block.from).number;
		if (scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2)
			return this.view.state.doc.lines + 1;
		return line + Math.min(1, Math.max(0, (y - block.top) / Math.max(1, block.height)));
	}

	#editorOffset(line: number): number {
		const { doc } = this.view.state;
		if (line > doc.lines) return this.view.scrollDOM.scrollHeight;
		const whole = Math.max(1, Math.floor(line));
		const block = this.view.lineBlockAt(doc.line(whole).from);
		return block.top + (line - whole) * block.height + this.#contentOffset();
	}

	#follow(side: Side, jump = false) {
		if (!this.enabled || this.preview.clientHeight === 0) return;
		const anchors = this.#measure();
		let target: number;
		let el: HTMLElement;
		if (side === 'preview') {
			target = lineToOffset(anchors, this.#editorLine());
			el = this.preview;
		} else {
			const atBottom =
				this.preview.scrollTop + this.preview.clientHeight >= this.preview.scrollHeight - 2;
			target = atBottom
				? this.view.scrollDOM.scrollHeight
				: this.#editorOffset(offsetToLine(anchors, this.preview.scrollTop));
			el = this.view.scrollDOM;
		}
		target = Math.max(0, Math.min(target, el.scrollHeight - el.clientHeight));
		this.#target = target;
		this.#follower = el;
		if (jump || reduced()) {
			this.#stop();
			el.scrollTop = target;
			return;
		}
		if (!this.#frame) this.#frame = requestAnimationFrame(this.#step);
	}

	#step = () => {
		this.#frame = 0;
		const el = this.#follower;
		if (!el) return;
		const current = el.scrollTop;
		let next = approach(current, this.#target);
		// scrollTop 会取整到设备像素，每帧至少走一像素，否则会停在离目标一点点的地方空转。
		if (Math.abs(next - current) < 1) next = this.#target;
		el.scrollTop = next;
		if (next !== this.#target) this.#frame = requestAnimationFrame(this.#step);
	};

	#stop() {
		if (this.#frame) cancelAnimationFrame(this.#frame);
		this.#frame = 0;
	}

	destroy() {
		this.#stop();
		for (const fn of this.#cleanup) fn();
		this.#cleanup = [];
	}
}
