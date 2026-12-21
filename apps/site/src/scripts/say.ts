/** 往状态栏里写一句话。每次都换一个新的元素，样式里的出现动作才会重来一遍。 */
export function say(status: HTMLElement, ...parts: (string | Node)[]) {
	if (parts.every((part) => part === '')) {
		status.replaceChildren();
		return;
	}
	const line = document.createElement('span');
	line.className = 'ui-said';
	line.append(...parts);
	status.replaceChildren(line);
}
