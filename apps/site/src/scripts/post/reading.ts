/**
 * 阅读设置：正文字体与字号。首帧前由 Page.astro 的早期脚本按同样的键写到 <html> 上，
 * 这里只负责改动：立刻写到 <html> 上并存下来。选回默认就删掉存储的值。
 */
type Setting = 'face' | 'size';
const fallback: Record<Setting, string> = { face: 'auto', size: 'm' };
const keys: Record<Setting, string> = { face: 'bakablog.face', size: 'bakablog.size' };

function current(setting: Setting) {
	return document.documentElement.dataset[setting] ?? fallback[setting];
}

function choose(setting: Setting, value: string) {
	const root = document.documentElement;
	const chosen = value !== fallback[setting];
	if (chosen) root.dataset[setting] = value;
	else delete root.dataset[setting];
	try {
		if (chosen) localStorage.setItem(keys[setting], value);
		else localStorage.removeItem(keys[setting]);
	} catch {
		// 存不下（隐私模式）时本页仍然生效，只是下次打开回到默认。
	}
}

export function setupReading(onChange: () => Promise<void> | void) {
	const panels = [...document.querySelectorAll<HTMLElement>('[data-settings]')];
	const inputs = panels.flatMap((panel) => [
		...panel.querySelectorAll<HTMLInputElement>('input[data-setting]'),
	]);
	const sync = () => {
		for (const input of inputs)
			input.checked = current(input.dataset.setting as Setting) === input.value;
	};
	sync();
	for (const input of inputs) {
		input.addEventListener('change', async () => {
			choose(input.dataset.setting as Setting, input.value);
			sync();
			await onChange();
		});
	}
	for (const panel of panels) panel.hidden = false;
}
