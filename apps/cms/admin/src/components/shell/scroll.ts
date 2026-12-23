/**
 * 换到一页之后滚到该在的位置。内容要等接口回来才长到那么高，所以边长边跟；
 * 站主先动手滚动、点按或打字，就不再拉回去。返回停止跟随的函数。
 */
export function scrollToPlace(top: number) {
	const place = () => {
		window.scrollTo({ top, behavior: 'instant' });
		return window.scrollY >= top - 1;
	};
	if (place()) return;
	const growth = new ResizeObserver(() => {
		if (place()) stop();
	});
	const touches = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
	function stop() {
		growth.disconnect();
		for (const type of touches) window.removeEventListener(type, stop);
	}
	for (const type of touches) window.addEventListener(type, stop, { passive: true });
	growth.observe(document.body);
	return stop;
}
