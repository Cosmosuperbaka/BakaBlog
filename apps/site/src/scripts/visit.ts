/** 一次访问怎么算：什么时候报、停留多久、读到哪里。碰浏览器的部分在 report.ts。 */
import type { VisitDevice, VisitProgress, VisitStart } from '@bakablog/contract';
import type { VisitTarget } from '../data/views.ts';

/** 这么久没有动静，就当人已经走开，往后不算停留。 */
const idle = 3 * 60_000;
/** 点了页内的链接，这么久之内的滚动是浏览器在带路。 */
const leap = 2000;

interface Options {
	/** 只往前走的毫秒数。 */
	now(): number;
	/** 屏幕顶边与底边落在正文的几成处，0 是开头，1 是末尾；没有正文时为 null。 */
	view(): { top: number; bottom: number } | null;
	/** 最多记多少秒。 */
	most: number;
	/** 报这次打开，返回送到了没有。 */
	start(): Promise<boolean>;
	/** 报到此刻为止的累计。 */
	progress(total: VisitProgress): void;
}

export function follow({ now, view, most, start, progress }: Options) {
	let arrived: Promise<boolean> | undefined;
	/** 读者上一次有动静的时刻，停留算到了这里；页面看不见时为 null。 */
	let since: number | null = null;
	let spent = 0;
	let reached = 0;
	let leapt: number | null = null;
	let sent: VisitProgress = { seconds: 0, depth: 0 };

	/** 点开脚注会一下子到文末，那不算读到底；回到读过的地方再接着算。 */
	function read() {
		const seen = view();
		if (!seen) return;
		if (leapt !== null) {
			if (now() < leapt + leap || seen.top > reached) return;
			leapt = null;
		}
		reached = Math.max(reached, Math.min(seen.bottom, 1));
	}
	function settle(from: number) {
		const time = now();
		spent += Math.min(time - from, idle);
		read();
		return time;
	}

	return {
		/** 页面到了读者眼前。预渲染的与在后台打开的，等到这时才报；切走再回来是同一次。 */
		show() {
			if (since !== null) return;
			since = now();
			arrived ??= start();
		},
		/** 读者动了一下。 */
		stir() {
			if (since !== null) since = settle(since);
		},
		/** 点了页内的链接。 */
		jump() {
			leapt = now();
		},
		/** 页面看不见了。之后还回不回来说不准，每次都报。 */
		leave() {
			if (since === null) return;
			settle(since);
			since = null;
			const total = {
				seconds: Math.min(Math.floor(spent / 1000), most),
				depth: Math.round(reached * 100),
			};
			if (total.seconds === sent.seconds && total.depth === sent.depth) return;
			sent = total;
			// 打开那次还没送到时，服务端不认识这个编号，会把进度丢掉。
			void arrived?.then((ok) => ok && progress(total));
		},
	};
}

/**
 * 页面到了读者眼前。预渲染的页面激活时先变成可见，过一会儿才不算预渲染；
 * 夹在中间发的请求仍带着预渲染的标记，服务端不记。
 */
export const shown = (page: { visibilityState: string; prerendering?: boolean }) =>
	page.visibilityState === 'visible' && !page.prerendering;

/** 读者没有要求「不要跟踪」。 */
export const welcome = (reader: { globalPrivacyControl?: boolean; doNotTrack: string | null }) =>
	!reader.globalPrivacyControl && reader.doNotTrack !== '1';

/** 平板的短边至少这么宽，单位 CSS 像素。 */
const tabletSide = 600;
export const deviceOf = (touch: boolean, width: number, height: number): VisitDevice =>
	touch ? (Math.min(width, height) < tabletSide ? 'phone' : 'tablet') : 'desktop';

/** 找不到的页面会出现在任何地址上，要找的是哪个只有打开时才知道。 */
export function pageOf(page: VisitTarget['page'], pathname: string): VisitStart['page'] {
	if (page.kind !== 'missing') return page;
	let path = pathname;
	try {
		path = decodeURI(pathname);
	} catch {
		// 编码是坏的就照原样记。
	}
	return { kind: 'missing', path: path.slice(0, 300) };
}

/** 查询串与片段里可能带着别处的私事，不送出去。 */
export const referrerOf = (referrer: string) => referrer.replace(/[?#].*$/su, '').slice(0, 500);
