/**
 * 保存键：Ctrl+S，macOS 上是 Cmd+S。页面只在窗口上接一处，焦点在正文、标题还是右栏都会冒泡上来。
 * 认出来就拦下浏览器自己的「保存网页」。
 */
export function isSaveKey(event: KeyboardEvent) {
	if (event.defaultPrevented || event.altKey || event.shiftKey) return false;
	if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 's') return false;
	event.preventDefault();
	return true;
}
