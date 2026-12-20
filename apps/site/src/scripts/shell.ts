/** 昼夜切换。没有脚本时开关不显示，昼夜跟随系统。 */
const root = document.documentElement;
const dark = matchMedia('(prefers-color-scheme: dark)');
const toggle = document.getElementById('ui-theme');

const isNight = () => (root.dataset.theme ? root.dataset.theme === 'dark' : dark.matches);
const label = () => toggle?.setAttribute('aria-label', isNight() ? '换成日间' : '换成夜间');

function setTheme(night: boolean) {
	// 选回系统当前的样子就不再记住，之后继续跟随系统。
	const chosen = night === dark.matches ? null : night ? 'dark' : 'light';
	if (chosen) root.dataset.theme = chosen;
	else delete root.dataset.theme;
	label();
	try {
		if (chosen) localStorage.setItem('bakablog.theme', chosen);
		else localStorage.removeItem('bakablog.theme');
	} catch {
		// 存不下（隐私模式）时本页仍然生效，只是下次打开回到跟随系统。
	}
}

toggle?.addEventListener('click', () => {
	const night = !isNight();
	const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
	if (document.startViewTransition && !calm) document.startViewTransition(() => setTheme(night));
	else setTheme(night);
});
dark.addEventListener('change', label);
label();
