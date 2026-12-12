/** 编辑器记住的偏好：布局与侧栏。存在本机，读不到或存不进去（隐私模式、配额满）时用默认值。 */

export type Layout = 'write' | 'split' | 'preview';
export type AsidePanel = 'outline' | 'issues';

export interface EditorPrefs {
	layout: Layout;
	aside: AsidePanel | null;
}

const KEY = 'bakablog.editor';
const defaults: EditorPrefs = { layout: 'split', aside: 'outline' };

const layouts = new Set<Layout>(['write', 'split', 'preview']);
const panels = new Set<AsidePanel>(['outline', 'issues']);

export function readPrefs(
	storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage,
): EditorPrefs {
	try {
		const raw = storage?.getItem(KEY);
		if (!raw) return { ...defaults };
		const data: unknown = JSON.parse(raw);
		if (typeof data !== 'object' || data === null) return { ...defaults };
		const { layout, aside } = data as Record<string, unknown>;
		return {
			layout: layouts.has(layout as Layout) ? (layout as Layout) : defaults.layout,
			aside:
				aside === null
					? null
					: panels.has(aside as AsidePanel)
						? (aside as AsidePanel)
						: defaults.aside,
		};
	} catch {
		return { ...defaults };
	}
}

export function writePrefs(
	prefs: EditorPrefs,
	storage: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage,
) {
	try {
		storage?.setItem(KEY, JSON.stringify(prefs));
	} catch {
		// 存不进去只是下次不记得，不影响写作。
	}
}
