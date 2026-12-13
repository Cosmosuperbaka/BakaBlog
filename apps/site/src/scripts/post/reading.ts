/** 阅读设置：与 early.js 共用同一个存储键与取值；改动立刻写到 <html> 上并存下来。 */
const key = 'bakablog:reading';
type Choice = { face: string; size: string };

function load(): Choice {
	const root = document.documentElement;
	return { face: root.dataset.face ?? 'auto', size: root.dataset.size ?? 'm' };
}

function save(choice: Choice) {
	const root = document.documentElement;
	if (choice.face === 'auto') delete root.dataset.face;
	else root.dataset.face = choice.face;
	if (choice.size === 'm') delete root.dataset.size;
	else root.dataset.size = choice.size;
	try {
		localStorage.setItem(key, JSON.stringify(choice));
	} catch {
		// 存不下（隐私模式）时本页仍然生效，只是下次打开回到默认。
	}
}

export function setupReading(onChange: () => Promise<void> | void) {
	const panels = [...document.querySelectorAll<HTMLElement>('[data-settings]')];
	const inputs = panels.flatMap((panel) => [
		...panel.querySelectorAll<HTMLInputElement>('input[data-setting]'),
	]);
	const sync = (choice: Choice) => {
		for (const input of inputs) {
			const setting = input.dataset.setting as keyof Choice;
			input.checked = choice[setting] === input.value;
		}
	};
	sync(load());
	for (const input of inputs) {
		input.addEventListener('change', async () => {
			const choice = { ...load(), [input.dataset.setting as keyof Choice]: input.value };
			save(choice);
			sync(choice);
			await onChange();
		});
	}
	for (const panel of panels) panel.hidden = false;
}
