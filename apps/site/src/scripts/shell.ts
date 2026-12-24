import { turn } from '@bakablog/design/turn';

/** 昼夜切换。没有脚本时开关不显示，昼夜跟随系统。 */
const key = 'bakablog.theme';
const root = document.documentElement;
const dark = matchMedia('(prefers-color-scheme: dark)');
const toggle = document.getElementById('ui-theme');

/** 位置已经恢复，之后上面的内容变高变矮时，照旧停在正读的地方。 */
root.style.overflowAnchor = 'auto';

const isNight = () => (root.dataset.theme ? root.dataset.theme === 'dark' : dark.matches);

/** 换上选定的配色，开关的名字与手机浏览器的顶栏跟着换。 */
function apply(chosen: string | null) {
	if (chosen) root.dataset.theme = chosen;
	else delete root.dataset.theme;
	toggle?.setAttribute('aria-label', isNight() ? '换成日间' : '换成夜间');
	const paper = getComputedStyle(root).backgroundColor;
	for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'))
		meta.content = paper;
}

function setTheme(night: boolean) {
	// 选回系统当前的样子就不再记住，之后继续跟随系统。
	const chosen = night === dark.matches ? null : night ? 'dark' : 'light';
	apply(chosen);
	try {
		if (chosen) localStorage.setItem(key, chosen);
		else localStorage.removeItem(key);
	} catch {
		// 存不下（隐私模式）时本页仍然生效，只是下次打开回到跟随系统。
	}
}

toggle?.addEventListener('click', () => {
	const night = !isNight();
	turn(toggle, () => setTheme(night));
});

/** 按记住的偏好重新取色：从往返缓存回来时，或者别的标签页刚换过。 */
function follow() {
	let chosen: string | null = null;
	try {
		chosen = localStorage.getItem(key);
	} catch {
		// 读不到就跟随系统。
	}
	apply(chosen === 'light' || chosen === 'dark' ? chosen : null);
}
window.addEventListener('pageshow', (event) => {
	if (event.persisted) follow();
});
window.addEventListener('storage', (event) => {
	if (event.key === key || event.key === null) follow();
});
dark.addEventListener('change', () => apply(root.dataset.theme ?? null));
apply(root.dataset.theme ?? null);

/** 平滑滚动只在点页内链接的这一次打开。一直开着，浏览器恢复上次的位置时也会滑一段。 */
window.addEventListener('click', ({ target }) => {
	if (!(target instanceof Element && target.closest('a[href^="#"]'))) return;
	root.dataset.glide = '';
	window.addEventListener('scrollend', () => delete root.dataset.glide, { once: true });
});
