/**
 * 外壳的增强脚本：昼夜切换与手机导航。没有脚本时页面照样完整：
 * 昼夜跟随系统，导航直接铺开（见 shell.css 里 .js 的条件）。
 */

const root = document.documentElement;
const dark = matchMedia('(prefers-color-scheme: dark)');
const calm = matchMedia('(prefers-reduced-motion: reduce)');

function isNight() {
	const chosen = root.dataset.theme;
	return chosen ? chosen === 'dark' : dark.matches;
}

const toggle = document.getElementById('ui-theme');
function label() {
	toggle?.setAttribute('aria-label', isNight() ? '换成日间' : '换成夜间');
}

function setTheme(night: boolean) {
	// 选回系统当前的样子就不再记住，之后继续跟随系统。
	if (night === dark.matches) {
		delete root.dataset.theme;
		localStorage.removeItem('bakablog.theme');
	} else {
		root.dataset.theme = night ? 'dark' : 'light';
		localStorage.setItem('bakablog.theme', root.dataset.theme);
	}
	label();
}

toggle?.addEventListener('click', () => {
	const night = !isNight();
	if (!document.startViewTransition || calm.matches) {
		setTheme(night);
		return;
	}
	// 新的一面从按钮处圆形展开，像月光从月亮那里漫开。
	const box = toggle.getBoundingClientRect();
	const x = box.left + box.width / 2;
	const y = box.top + box.height / 2;
	root.style.setProperty('--ui-reveal-x', `${x}px`);
	root.style.setProperty('--ui-reveal-y', `${y}px`);
	root.style.setProperty(
		'--ui-reveal-r',
		`${Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))}px`,
	);
	root.dataset.switching = '';
	const transition = document.startViewTransition(() => setTheme(night));
	transition.finished.finally(() => delete root.dataset.switching);
});
dark.addEventListener('change', label);
label();

const mast = document.querySelector<HTMLElement>('.ui-mast');
const navButton = document.getElementById('ui-nav-toggle');
const nav = document.getElementById('ui-nav');

function setOpen(open: boolean) {
	if (!mast || !navButton) return;
	mast.toggleAttribute('data-open', open);
	navButton.setAttribute('aria-expanded', String(open));
	navButton.setAttribute('aria-label', open ? '收起导航' : '展开导航');
	root.classList.toggle('ui-locked', open);
	if (open) nav?.querySelector<HTMLElement>('a')?.focus();
}

navButton?.addEventListener('click', () => setOpen(!mast?.hasAttribute('data-open')));
document.addEventListener('keydown', (event) => {
	if (event.key === 'Escape' && mast?.hasAttribute('data-open')) {
		setOpen(false);
		navButton?.focus();
	}
});
// 宽屏时导航本来就铺开，窗口拉宽后不留着锁住的滚动。
matchMedia('(width >= 64rem)').addEventListener('change', (event) => {
	if (event.matches) setOpen(false);
});
