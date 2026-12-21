/** 快捷键：键位写成两种编辑面共用的格式（Mod 在 macOS 上是 Cmd，其余是 Ctrl），显示时再换成各平台的写法。 */

export const isMac =
	typeof navigator !== 'undefined' &&
	/Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);

export const keys = {
	bold: 'Mod-b',
	italic: 'Mod-i',
	strike: 'Mod-Shift-x',
	code: 'Mod-e',
	mark: 'Mod-Shift-h',
	link: 'Mod-k',
	h2: 'Mod-Alt-2',
	h3: 'Mod-Alt-3',
	h4: 'Mod-Alt-4',
	paragraph: 'Mod-Alt-0',
	ul: 'Mod-Shift-8',
	ol: 'Mod-Shift-7',
	task: 'Mod-Shift-9',
	quote: 'Mod-Shift-.',
	codeBlock: 'Mod-Alt-c',
	footnote: 'Mod-Alt-f',
	save: 'Mod-s',
	preview: 'Mod-\\',
	find: 'Mod-f',
	replace: 'Mod-h',
	undo: 'Mod-z',
	redo: 'Mod-Shift-z',
} as const;

const macSymbols: Record<string, string> = {
	Mod: '⌘',
	Shift: '⇧',
	Alt: '⌥',
	Ctrl: '⌃',
	Enter: '↩',
};

/** 把 `Mod-Shift-x` 写成 `Ctrl+Shift+X` 或 `⌘⇧X`。 */
export function keyLabel(key: string, mac = isMac): string {
	const parts = key.split(/-(?!$)/);
	const named = parts.map((p) => {
		if (mac && macSymbols[p]) return macSymbols[p];
		if (p === 'Mod') return 'Ctrl';
		if (p === 'Enter') return 'Enter';
		return p.length === 1 ? p.toUpperCase() : p;
	});
	return mac ? named.join('') : named.join('+');
}
