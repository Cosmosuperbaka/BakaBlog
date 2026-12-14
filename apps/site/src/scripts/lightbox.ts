/**
 * 相册的灯箱：点照片在 <dialog> 里看原图，左右键或按钮翻页，Esc 或点空白处关上。
 * 照片本身是指向原图的链接，脚本不在时照常跳到原图；按住修饰键点击也照常在新标签打开。
 * 打开时焦点落在对话框本身，不落在翻页键上；翻页后的序号与图注在 aria-live 里播报。
 */

const dialog = document.querySelector<HTMLDialogElement>('[data-lightbox]');
const links = [...document.querySelectorAll<HTMLAnchorElement>('a[data-photo]')];

if (dialog && links.length > 0) {
	const img = dialog.querySelector<HTMLImageElement>('[data-lightbox-img]');
	const caption = dialog.querySelector<HTMLElement>('[data-lightbox-caption]');
	const count = dialog.querySelector<HTMLElement>('[data-lightbox-count]');
	if (!img || !caption || !count) throw new Error('灯箱缺少部件');
	let current = 0;
	let opener: HTMLAnchorElement | null = null;

	function show(index: number) {
		current = (index + links.length) % links.length;
		const link = links[current];
		if (!link || !img || !caption || !count) return;
		const thumb = link.querySelector('img');
		img.src = link.href;
		img.alt = thumb?.alt ?? '';
		img.width = Number(link.dataset.width);
		img.height = Number(link.dataset.height);
		img.style.backgroundColor = thumb?.style.backgroundColor ?? '';
		const text = link.closest('figure')?.querySelector('figcaption span')?.textContent ?? '';
		caption.textContent = text;
		caption.hidden = !text;
		count.textContent = `${current + 1} / ${links.length}`;
		dialog?.toggleAttribute('data-single', links.length === 1);
	}

	for (const link of links) {
		link.addEventListener('click', (event) => {
			if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
				return;
			event.preventDefault();
			opener = link;
			show(Number(link.dataset.photo));
			dialog.showModal();
			// showModal 默认把焦点给第一个按钮「上一张」，键盘读者再按一次回车就翻页了，改落在对话框本身。
			dialog.focus();
		});
	}
	dialog.addEventListener('click', (event) => {
		const target = event.target as HTMLElement;
		const step = target.closest<HTMLElement>('[data-lightbox-step]')?.dataset.lightboxStep;
		if (step) show(current + Number(step));
		else if (target === dialog || target.closest('[data-lightbox-close]')) dialog.close();
	});
	dialog.addEventListener('keydown', (event) => {
		if (event.key === 'ArrowLeft') show(current - 1);
		if (event.key === 'ArrowRight') show(current + 1);
	});
	dialog.addEventListener('close', () => {
		// 关上后焦点回到看到的那一张，翻过页就落在翻到的那一张上。
		(links[current] ?? opener)?.focus();
		img.removeAttribute('src');
	});
}
