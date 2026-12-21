/** 代码块的复制按钮。行号与折行标记都由样式画出，取到的就是代码原文。 */
export function setupCopy(root: ParentNode) {
	for (const button of root.querySelectorAll<HTMLButtonElement>('[data-copy]')) {
		const label = button.querySelector('span');
		const code = button.closest('figure')?.querySelector('pre');
		if (!label || !code) continue;
		const idle = label.textContent;
		let timer = 0;
		button.addEventListener('click', async () => {
			try {
				await navigator.clipboard.writeText(code.textContent.replace(/\n$/u, ''));
				label.textContent = button.dataset.done ?? idle;
				button.dataset.state = 'done';
			} catch {
				label.textContent = button.dataset.failed ?? idle;
				delete button.dataset.state;
			}
			clearTimeout(timer);
			timer = window.setTimeout(() => {
				label.textContent = idle;
				delete button.dataset.state;
			}, 1600);
		});
	}
}
