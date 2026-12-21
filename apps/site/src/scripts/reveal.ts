/**
 * 读到哪里，哪里才入场：打开时还在视口下方的区块先等着，滚到了再升起。
 * 只是把样式里已有的入场推迟，脚本不运行或读者要求减弱动效时，全部在打开时直接就位。
 */
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
/** 同一批露面的依次出场，排到这个数就不再往后拖。 */
const queue = 6;

if (!calm) {
	const enter = new IntersectionObserver(
		(entries) => {
			let order = 0;
			for (const { isIntersecting, target } of entries) {
				if (!isIntersecting) continue;
				const block = target as HTMLElement;
				enter.unobserve(block);
				if (block.dataset.open) {
					block.dataset.open = 'now';
					continue;
				}
				block.style.setProperty('--i', String(Math.min(order++, queue)));
				block.style.setProperty('--late', '0');
				delete block.dataset.wait;
			}
		},
		{ rootMargin: '0px 0px -40px' },
	);
	const below = (block: Element) => block.getBoundingClientRect().top > innerHeight;
	for (const block of document.querySelectorAll<HTMLElement>('.ui-rise, .ui-rule')) {
		if (!below(block)) continue;
		block.dataset.wait = '';
		enter.observe(block);
	}
	for (const quote of document.querySelectorAll<HTMLElement>(
		'.prose > :is(.md-pull, .md-quote:has(> .md-pull))',
	)) {
		if (!below(quote)) continue;
		quote.dataset.open = 'wait';
		enter.observe(quote);
	}
	for (const image of document.querySelectorAll<HTMLImageElement>('main img')) {
		if (image.complete) continue;
		image.addEventListener('load', () => (image.dataset.arrived = ''), { once: true });
	}
}
