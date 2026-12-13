/**
 * 目录跟随与月相进度。进度按正文从版心顶到版心底读过的比例算，写进 --ui-progress；
 * 读完时 --ui-done 为 1，月旁开出本篇的花。当前小节取最后一个越过屏幕上方三成的标题。
 */
export function setupToc(prose: HTMLElement) {
	const tocs = [...document.querySelectorAll<HTMLElement>('[data-toc]')];
	if (!tocs.length) return;
	const links = tocs.flatMap((toc) => [...toc.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')]);
	const target = (link: HTMLAnchorElement) => decodeURIComponent(link.hash.slice(1));
	const titles = new Map(links.map((link) => [target(link), link.textContent ?? '']));
	const headings = [...titles.keys()].flatMap((id) => document.getElementById(id) ?? []);
	const now = document.querySelector<HTMLElement>('[data-toc-now]');
	const fallback = now?.textContent ?? '';
	let current: string | null = null;
	let frame = 0;

	function update() {
		frame = 0;
		const box = prose.getBoundingClientRect();
		const read = Math.min(1, Math.max(0, -box.top / Math.max(1, box.height - innerHeight * 0.6)));
		for (const toc of tocs) {
			toc.style.setProperty('--ui-progress', read.toFixed(3));
			toc.style.setProperty('--ui-done', read > 0.985 ? '1' : '0');
		}
		const line = innerHeight * 0.3;
		const active = headings.findLast((heading) => heading.getBoundingClientRect().top < line);
		const id = active?.id ?? null;
		if (id === current) return;
		current = id;
		for (const link of links) {
			if (target(link) === id) link.setAttribute('aria-current', 'location');
			else link.removeAttribute('aria-current');
		}
		if (now) now.textContent = (id && titles.get(id)) || fallback;
	}
	const schedule = () => {
		if (!frame) frame = requestAnimationFrame(update);
	};
	addEventListener('scroll', schedule, { passive: true });
	addEventListener('resize', schedule, { passive: true });
	update();

	// 窄条里点了目录项就收起来，让出正文。
	for (const bar of document.querySelectorAll<HTMLDetailsElement>('details[data-toc]')) {
		bar.addEventListener('click', (event) => {
			if ((event.target as Element).closest('a[href^="#"]')) bar.open = false;
		});
	}
}
