/** 上报访问：打开时报一次，离开时报停留与读到的位置。记什么见契约的 visits.ts，说明写在关于页。 */
import type { VisitProgress, VisitStart } from '@bakablog/contract';
import type { VisitTarget } from '../data/views.ts';
import { deviceOf, follow, pageOf, referrerOf, shown, welcome } from './visit.ts';

function report(target: VisitTarget) {
	const id = crypto.randomUUID();
	/**
	 * 送不到就算了，不重试。按 text/plain 送，跨来源不用先问一遍；带上 Cookie 是为了认出站主，
	 * 站主自己看不计数；页面关掉以后也接着送完。
	 */
	const send = (url: string, data: VisitStart | VisitProgress) =>
		fetch(url, {
			method: 'POST',
			mode: 'no-cors',
			credentials: 'include',
			keepalive: true,
			body: JSON.stringify(data),
		}).then(
			() => true,
			() => false,
		);

	const body = document.querySelector('[data-post-body]');
	/** 正文到脚注为止，读完正文没看脚注也是读到底。 */
	const notes = body?.querySelector('.md-footnotes');
	const visit = follow({
		now: () => performance.now(),
		view() {
			if (!body) return null;
			const box = body.getBoundingClientRect();
			const height = (notes?.getBoundingClientRect().top ?? box.bottom) - box.top;
			return { top: -box.top / height, bottom: (innerHeight - box.top) / height };
		},
		most: target.most,
		start: () =>
			send(target.start, {
				id,
				page: pageOf(target.page, location.pathname),
				referrer: referrerOf(document.referrer),
				device: deviceOf(matchMedia('(pointer: coarse)').matches, screen.width, screen.height),
			}),
		progress: (total) => void send(target.progress.replace(':id', id), total),
	});

	const look = () => (shown(document) ? visit.show() : visit.leave());
	document.addEventListener('visibilitychange', look);
	document.addEventListener('prerenderingchange', look);
	// 有的浏览器进出往返缓存时不报可见与否的变化。
	addEventListener('pageshow', look);
	addEventListener('pagehide', visit.leave);
	for (const sign of ['scroll', 'keydown', 'pointerdown', 'pointermove'])
		addEventListener(sign, visit.stir, { capture: true, passive: true });
	addEventListener('click', ({ target }) => {
		const link = target instanceof Element && target.closest('a[href^="#"]');
		if (link) visit.jump(link.hasAttribute('data-footnote-ref'));
	});
	look();
}

const { visit } = document.body.dataset;
if (visit && welcome(navigator)) report(JSON.parse(visit));
