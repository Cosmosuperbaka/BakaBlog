// @vitest-environment happy-dom

import { runScopeHandlers, EditorView as SourceView } from '@codemirror/view';
import type { EditorView as VisualView } from 'prosemirror-view';
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sourceSurface } from '../editor/cm/surface.ts';
import Editor from '../editor/Editor.svelte';
import type { EditorMode } from '../editor/types.ts';
import { visualSurface } from '../editor/visual/surface.ts';

// 测试进程默认解析到服务端入口，挂载组件需要客户端的生命周期。
vi.mock('svelte', async () => {
	const base = import.meta.resolve('svelte/package.json');
	const { exports } = await import('svelte/package.json');
	await import(new URL(exports['./internal/init-operations'].browser, base).href);
	return import(new URL(exports['.'].browser, base).href);
});
// 原文块的小预览在 Worker 里渲染，测试环境没有 Worker。
vi.mock('../editor/preview/fragments.ts', () => ({
	FragmentRenderer: class {
		render() {}
		dispose() {}
	},
}));
/** 可视编辑面不把视图交出来，建立时记下，用来模拟键入。 */
const visual = vi.hoisted((): VisualView[] => []);
vi.mock('prosemirror-view', async (original) => {
	const actual = await original<typeof import('prosemirror-view')>();
	return {
		...actual,
		EditorView: class extends actual.EditorView {
			constructor(...args: ConstructorParameters<typeof actual.EditorView>) {
				super(...args);
				visual.push(this);
			}
		},
	};
});
// happy-dom 不排版，坐标一律给零。
Range.prototype.getClientRects = () => [new DOMRect()] as unknown as DOMRectList;

let app: ReturnType<typeof mount>;
afterEach(() => unmount(app));

/** 两种编辑面各自的键入方式。 */
const typing: Record<EditorMode, () => { type(text: string): void; press(key: string): void }> = {
	visual() {
		const view = visual.at(-1) as VisualView;
		return {
			type(text) {
				for (const char of text) {
					const { from, to } = view.state.selection;
					const insert = () => view.state.tr.insertText(char, from, to);
					if (!view.someProp('handleTextInput', (handle) => handle(view, from, to, char, insert)))
						view.dispatch(insert());
				}
			},
			press(key) {
				const event = new KeyboardEvent('keydown', { key });
				view.someProp('handleKeyDown', (handle) => handle(view, event));
			},
		};
	},
	source() {
		const view = SourceView.findFromDOM(document.querySelector('.cm-editor') as HTMLElement);
		if (!view) throw new Error('没有编辑面');
		return {
			type(text) {
				for (const char of text)
					view.dispatch(view.state.replaceSelection(char), { userEvent: 'input.type' });
			},
			press: (key) => void runScopeHandlers(view, new KeyboardEvent('keydown', { key }), 'editor'),
		};
	},
};

describe.each<EditorMode>(['visual', 'source'])('%s 模式的斜杠菜单', (mode) => {
	it('读屏知道菜单在哪、选中的是哪一项；没有对得上的写法时念出来，收起后不留痕迹', async () => {
		app = mount(Editor, {
			target: document.body,
			props: {
				value: '',
				mode,
				make: mode === 'visual' ? visualSurface : sourceSurface,
				attributes: { role: 'textbox' },
				media: new Map(),
				posts: new Map(),
				readerOrigin: null,
				upload: vi.fn(),
				pickMedia: vi.fn(),
				notify: vi.fn(),
			},
		});
		flushSync();
		const area = document.querySelector('[contenteditable="true"]') as HTMLElement;
		expect(area.getAttribute('aria-haspopup')).toBe('listbox');
		expect(area.getAttribute('aria-autocomplete')).toBe('list');
		const { type, press } = typing[mode]();
		const state = () => {
			flushSync();
			const list = document.getElementById(area.getAttribute('aria-controls') ?? '');
			const option = document.getElementById(area.getAttribute('aria-activedescendant') ?? '');
			return { list, option, said: document.querySelector('[role="status"]')?.textContent };
		};

		type('/');
		const first = state();
		expect(first.list?.getAttribute('role')).toBe('listbox');
		expect(first.option?.getAttribute('aria-selected')).toBe('true');
		expect(first.said).toBe('');
		press('ArrowDown');
		const second = state();
		expect(second.option?.getAttribute('aria-selected')).toBe('true');
		expect(second.option).not.toBe(first.option);
		expect(document.querySelectorAll('[aria-selected="true"]')).toHaveLength(1);

		type('没有这种');
		expect(state()).toMatchObject({ list: null, option: null });
		expect(state().said).toContain('没有这种');
		expect(document.querySelector('[role="listbox"]')).toBeNull();

		press('Escape');
		expect(state().said).toBe('');
		expect(area.hasAttribute('aria-controls')).toBe(false);
		expect(area.hasAttribute('aria-activedescendant')).toBe(false);
		expect(area.getAttribute('role')).toBe('textbox');
	});
});
