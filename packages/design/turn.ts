let latest: ViewTransition | undefined;

/**
 * 昼夜翻面：新的一面从开关处铺开，动作写在 motion.css。
 * 浏览器不支持页面过渡，或者读者要求减弱动效时，直接换。
 */
export function turn(from: Element, change: () => void | Promise<void>) {
	const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
	if (!document.startViewTransition || calm) {
		void change();
		return;
	}
	const root = document.documentElement;
	const box = from.getBoundingClientRect();
	const x = box.left + box.width / 2;
	const y = box.top + box.height / 2;
	const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
	root.style.setProperty('--turn-x', `${x}px`);
	root.style.setProperty('--turn-y', `${y}px`);
	root.style.setProperty('--turn-r', `${radius}px`);
	root.dataset.turning = '';
	const transition = document.startViewTransition(change);
	latest = transition;
	const settle = () => {
		// 连按两次时前一次会被跳过，标记留给后一次收。
		if (latest !== transition) return;
		delete root.dataset.turning;
		for (const name of ['--turn-x', '--turn-y', '--turn-r']) root.style.removeProperty(name);
	};
	transition.finished.then(settle, settle);
}
