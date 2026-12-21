import type { Attachment } from 'svelte/attachments';
import { cubicOut } from 'svelte/easing';
import { slide, type TransitionConfig } from 'svelte/transition';

/**
 * 管理界面里要靠脚本才做得出的几个动作：腾出位置、收起离开、挪到新位置、指示跟着走。
 * 只管出现的动作一律写在样式里，用 @bakablog/design/motion.css 的词汇。
 * 时长从令牌取：减弱动效时令牌归零，这里跟着不动，不另外判断。
 */

type Token = '--t-1' | '--t-2' | '--t-3';

function token(name: string) {
	return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}
/** 时长令牌的毫秒数。构建压缩后 420ms 会写成 .42s，两种写法都认。 */
export function ms(name: Token) {
	const text = token(name);
	const value = Number.parseFloat(text);
	if (!Number.isFinite(value)) return 0;
	return text.endsWith('ms') ? value : value * 1000;
}

/** 在屏幕上停留过一帧的条目，用来分辨哪些是原来就在的。 */
const settled = new WeakSet<Element>();
function settle(nodes: Iterable<Element>) {
	const list = [...nodes];
	requestAnimationFrame(() => {
		for (const node of list) settled.add(node);
	});
}
/** 整批换掉（翻页、换筛选）时一条旧的也没留下，这时逐条退场只会让新旧两批叠在一起。 */
function replaced(node: Element) {
	const others = [...(node.parentElement?.children ?? [])].filter(
		(other) => other !== node && !(other as HTMLElement).inert,
	);
	return others.length > 0 && !others.some((other) => settled.has(other));
}

/**
 * 展开与收起：把下面的内容推开或收回，用在提示条、报错、补充的字段上。
 * 放在纵向的弹性容器里时连同间距一起收放；still 时直接换，用在同一位置有别的内容顶替的场合。
 */
export function fold(node: HTMLElement, { still = false } = {}): TransitionConfig {
	const duration = still ? 0 : ms('--t-3');
	if (!duration) return { duration };
	const base = slide(node, { duration, easing: cubicOut });
	const parent = node.parentElement && getComputedStyle(node.parentElement);
	const stacked = parent?.display === 'flex' && parent.flexDirection === 'column';
	const gap = (stacked && Number.parseFloat(parent.rowGap)) || 0;
	const { marginBottom, opacity } = getComputedStyle(node);
	const margin = Number.parseFloat(marginBottom) || 0;
	return {
		...base,
		css: (t, u) =>
			`${base.css?.(t, u)};opacity:${t * Number(opacity)};margin-bottom:${t * margin - u * gap}px`,
	};
}

/** 列表里的一条离开：原地淡出，其余的由 flow 滑过来补位。 */
export function leave(node: HTMLElement): TransitionConfig | (() => TransitionConfig) {
	const duration = ms('--t-2');
	if (!duration) return { duration };
	// 等同一批要走的都标上 inert 再看，才知道是走了几条还是整批换掉。
	return () => ({ duration: replaced(node) ? 0 : duration, css: (t) => `opacity:${t}` });
}

/** 同一批露面的依次出场，排到这个数就不再往后拖。 */
const queue = 8;

/**
 * 挂在列表、网格或表体上：新来的依次升起，换了位置的滑过去。
 * 条目要按稳定的键渲染，没变的条目不会动。
 */
export const flow: Attachment<HTMLElement> = (box) => {
	const places = new Map<HTMLElement, { x: number; y: number }>();
	let width = box.clientWidth;
	let view = window.innerWidth;
	let latest: Animation[] = [];
	const items = () => [...box.children] as HTMLElement[];

	/** 相对容器的位置。外层在做动画时 offsetParent 会临时换人，减掉容器自己的那一份才前后可比。 */
	function measure(node: HTMLElement) {
		if (node.offsetParent === box) return { x: node.offsetLeft, y: node.offsetTop };
		return { x: node.offsetLeft - box.offsetLeft, y: node.offsetTop - box.offsetTop };
	}
	/** wait：有旧的条目正在让位，等它们滑开再升起，字才不会叠在一起。 */
	function enter(node: HTMLElement, order: number, wait: boolean) {
		const delay = `${wait ? 'var(--t-2) + ' : ''}var(--t-step) / 2 * ${Math.min(order, queue)}`;
		node.style.animation = `ui-rise var(--t-3) var(--ease-rise) calc(${delay}) backwards`;
		const done = (event: AnimationEvent) => {
			if (event.target !== node || event.animationName !== 'ui-rise') return;
			node.style.animation = '';
			node.removeEventListener('animationend', done);
		};
		node.addEventListener('animationend', done);
	}
	function track(move = true) {
		const duration = move ? ms('--t-3') : 0;
		const easing = duration ? token('--ease-slide') : '';
		const present = items();
		const fresh: HTMLElement[] = [];
		const moving: Animation[] = [];
		for (const node of present) {
			const from = places.get(node);
			const to = measure(node);
			places.set(node, to);
			if (!from) {
				fresh.push(node);
				continue;
			}
			const [x, y] = [from.x - to.x, from.y - to.y];
			// 叠加在还没走完的上一次之上，连着点也不会跳。
			if (duration && (x || y))
				moving.push(
					node.animate([{ translate: `${x}px ${y}px` }, { translate: '0px 0px' }], {
						duration,
						easing,
						composite: 'add',
					}),
				);
		}
		if (move) for (const [order, node] of fresh.entries()) enter(node, order, moving.length > 0);
		if (moving.length) mark(moving);
		const alive = new Set(present);
		for (const node of places.keys()) if (!alive.has(node)) places.delete(node);
		settle(present);
	}

	/** 滑动期间在容器上留个记号：会裁切的外框（表格的横向滚动框）凭它让出余地。 */
	function mark(moving: Animation[]) {
		latest = moving;
		box.dataset.moving = '';
		void Promise.allSettled(moving.map((animation) => animation.finished)).then(() => {
			if (latest === moving) delete box.dataset.moving;
		});
	}

	track();
	const changes = new MutationObserver(() => track());
	changes.observe(box, { childList: true });
	// 旁边多出或收走一栏时格子重新排，也滑过去；拖动窗口、条目自己展开时只记下新位置。
	const size = new ResizeObserver(() => {
		track(box.clientWidth !== width && window.innerWidth === view);
		width = box.clientWidth;
		view = window.innerWidth;
	});
	size.observe(box);
	return () => {
		changes.disconnect();
		size.disconnect();
	};
};

/** 图片到了才显影；已经在缓存里的直接显示。 */
export const develop: Attachment<HTMLImageElement> = (img) => {
	if (img.complete) return;
	img.style.opacity = '0';
	const show = (event: Event) => {
		img.style.opacity = '';
		if (event.type === 'load') img.style.animation = 'ui-develop var(--t-rise) var(--ease-rise)';
	};
	const once = { once: true };
	img.addEventListener('load', show, once);
	img.addEventListener('error', show, once);
	return () => {
		img.removeEventListener('load', show);
		img.removeEventListener('error', show);
	};
};

interface Mark {
	node: HTMLElement;
	x: number;
	y: number;
	width: number;
	height: number;
}
/** 各组指示上一次停在哪里。换页时整组会重新挂载，靠它接着从原处滑。 */
const marks = new Map<string, Mark>();

/**
 * 当前项的指示（墨底、红线）从上一项滑到这一项。挂在整组的容器上，当前项带 class="on"，
 * 指示画在它的伪元素里；group 是这一组的名字，同名的一组换页重挂载后还接得上。
 */
export function glide(
	group: string,
	pseudoElement: '::before' | '::after',
	/** 用方向键连着走的菜单要跟得上手，给短的。 */
	pace: Token = '--t-3',
): Attachment<HTMLElement> {
	return (box) => {
		let mine: Mark | undefined;

		function measure(node: HTMLElement): Mark {
			const frame = box.getBoundingClientRect();
			const { left, top, width, height } = node.getBoundingClientRect();
			return { node, x: left - frame.left, y: top - frame.top, width, height };
		}
		function follow() {
			const node = box.querySelector<HTMLElement>('.on');
			if (!node?.offsetWidth) return;
			const last = marks.get(group);
			const to = measure(node);
			mine = to;
			marks.set(group, to);
			if (!last || last.node === node) return;
			// 上一项还在就按它现在的位置算：中间可能换过行、拖过窗口。
			const from = box.contains(last.node) ? measure(last.node) : last;
			node.animate(
				[
					{
						transformOrigin: '0 0',
						translate: `${from.x - to.x}px ${from.y - to.y}px`,
						scale: `${from.width / to.width} ${from.height / to.height}`,
					},
					{ transformOrigin: '0 0', translate: '0px 0px', scale: '1 1' },
				],
				{ duration: ms(pace), easing: token('--ease-slide'), pseudoElement },
			);
		}

		follow();
		const changes = new MutationObserver(follow);
		changes.observe(box, {
			subtree: true,
			childList: true,
			attributes: true,
			attributeFilter: ['class'],
		});
		return () => {
			changes.disconnect();
			// 同一刻没有接上的，说明是真的离开了这一组，下次进来从头开始。
			requestAnimationFrame(() => {
				if (mine && marks.get(group) === mine) marks.delete(group);
			});
		};
	};
}
