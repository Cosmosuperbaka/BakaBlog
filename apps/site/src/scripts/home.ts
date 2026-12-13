/**
 * 首页的增强：入场只在本次会话播一次；栏目筛选的重排用 View Transitions 过渡，
 * 列表高度锁在「全部」时的高度。没有脚本时 :has() 照样能筛，只是不过渡、高度会变。
 */

import { calm } from './motion.ts';

try {
	sessionStorage.setItem('bakablog.intro', '1');
} catch {
	// 存储不可用时每次都播入场，不影响阅读。
}

const section = document.querySelector<HTMLElement>('.ui-latest');
const grid = section?.querySelector<HTMLElement>('.ui-latest__grid');

function current() {
	return section?.querySelector<HTMLInputElement>('input[name="ui-filter"]:checked')?.value;
}

function hold() {
	if (!grid || current() !== 'all') return;
	grid.style.removeProperty('--ui-hold');
	grid.style.setProperty('--ui-hold', `${grid.offsetHeight}px`);
}

if (section && grid) {
	hold();
	new ResizeObserver(() => {
		if (current() === 'all') hold();
	}).observe(section);
	const cards = [...grid.querySelectorAll<HTMLElement>('.ui-card')];
	// 先拦下默认的勾选，在过渡里再勾上，新旧两帧才拍得到。
	section.addEventListener('click', (event) => {
		const input = (event.target as Element).closest<HTMLInputElement>('input[name="ui-filter"]');
		if (!input || input.checked || !document.startViewTransition || calm.matches) return;
		event.preventDefault();
		cards.forEach((card, index) => {
			card.style.viewTransitionName = `ui-card-${index}`;
		});
		const transition = document.startViewTransition(() => {
			input.checked = true;
		});
		transition.finished.finally(() => {
			for (const card of cards) card.style.removeProperty('view-transition-name');
		});
	});
}
