/** 文末：分享按钮与落款的印。 */
export function setupShare() {
	const box = document.querySelector<HTMLElement>('[data-share]');
	if (!box) return;
	const status = box.querySelector<HTMLElement>('[data-status]');
	const url =
		document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href ?? location.href;
	const say = (text: string, error = false) => {
		if (!status) return;
		status.textContent = text;
		status.toggleAttribute('data-error', error);
	};
	box.querySelector('[data-copy]')?.addEventListener('click', async () => {
		try {
			await navigator.clipboard.writeText(url);
			say('链接已复制');
		} catch {
			say('没能写入剪贴板，请从地址栏复制', true);
		}
	});
	const native = box.querySelector<HTMLButtonElement>('[data-native]');
	if (native && 'share' in navigator) {
		native.hidden = false;
		native.addEventListener('click', async () => {
			try {
				await navigator.share({ title: document.title, url });
			} catch (error) {
				// 读者自己取消分享不算出错。
				if (!(error instanceof DOMException && error.name === 'AbortError'))
					say('分享没有成功', true);
			}
		});
	}
	box.hidden = false;
}

/** 落款的印滚到眼前时钤下去，只钤一次。 */
export function setupStamp() {
	const seals = document.querySelectorAll<HTMLElement>('[data-stamp]');
	if (!seals.length || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
	const observer = new IntersectionObserver(
		(entries) => {
			for (const entry of entries) {
				if (!entry.isIntersecting) continue;
				entry.target.classList.add('pt-seal--stamp');
				observer.unobserve(entry.target);
			}
		},
		{ rootMargin: '0px 0px -15% 0px' },
	);
	for (const seal of seals) {
		// 先藏起来等着钤；印本身没有信息，藏起来也不丢内容。
		seal.style.opacity = '0';
		seal.addEventListener('animationstart', () => seal.style.removeProperty('opacity'), {
			once: true,
		});
		observer.observe(seal);
	}
}
