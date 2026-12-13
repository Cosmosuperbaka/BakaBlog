/**
 * 边注：宽屏上注释号指向的文末注释是隐藏的，点注释号改为让同一条边注亮一下；
 * 窄屏上边注隐藏，照常跳到文末。
 */
export function setupNotes(prose: HTMLElement) {
	prose.addEventListener('click', (event) => {
		const ref = (event.target as Element).closest<HTMLAnchorElement>('a[data-footnote-ref]');
		if (!ref) return;
		const id = decodeURIComponent(ref.hash.slice(1));
		const note = prose.querySelector<HTMLElement>(`.ui-sidenote[data-note="${CSS.escape(id)}"]`);
		if (!note?.checkVisibility()) return;
		event.preventDefault();
		note.classList.remove('ui-sidenote--lit');
		// 重新触发动画：先移除再在下一帧加回。
		requestAnimationFrame(() => note.classList.add('ui-sidenote--lit'));
	});
}
