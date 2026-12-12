/** 快捷键：键位写成 CodeMirror 的格式（Mod 在 macOS 上是 Cmd，其余是 Ctrl），显示时再换成各平台的写法。 */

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
	focus: 'Mod-Shift-Enter',
	find: 'Mod-f',
	replace: 'Mod-h',
	help: 'Mod-/',
	undo: 'Mod-z',
	redo: 'Mod-Shift-z',
} as const;

export type ShortcutName = keyof typeof keys;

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

export interface ShortcutGroup {
	title: string;
	items: readonly { label: string; key: string }[];
}

/** 快捷键说明面板里的分组。编辑区自带的移动、选择不在这里重复。 */
export const shortcutGroups: readonly ShortcutGroup[] = [
	{
		title: '行内',
		items: [
			{ label: '着重', key: keys.bold },
			{ label: '强调', key: keys.italic },
			{ label: '删除线', key: keys.strike },
			{ label: '行内代码', key: keys.code },
			{ label: '高亮', key: keys.mark },
			{ label: '链接', key: keys.link },
		],
	},
	{
		title: '段落',
		items: [
			{ label: '二级标题', key: keys.h2 },
			{ label: '三级标题', key: keys.h3 },
			{ label: '四级标题', key: keys.h4 },
			{ label: '改回正文', key: keys.paragraph },
			{ label: '无序列表', key: keys.ul },
			{ label: '有序列表', key: keys.ol },
			{ label: '任务列表', key: keys.task },
			{ label: '引用', key: keys.quote },
			{ label: '代码块', key: keys.codeBlock },
			{ label: '脚注', key: keys.footnote },
		],
	},
	{
		title: '列表与表格',
		items: [
			{ label: '列表里加深一级 / 表格里下一格', key: 'Tab' },
			{ label: '列表里退回一级 / 表格里上一格', key: 'Shift-Tab' },
			{ label: '插入写法（空行行首）', key: '/' },
		],
	},
	{
		title: '编辑器',
		items: [
			{ label: '保存', key: keys.save },
			{ label: '切换预览', key: keys.preview },
			{ label: '专注模式', key: keys.focus },
			{ label: '查找', key: keys.find },
			{ label: '查找替换', key: keys.replace },
			{ label: '撤销', key: keys.undo },
			{ label: '重做', key: keys.redo },
			{ label: '快捷键与写法', key: keys.help },
		],
	},
];
