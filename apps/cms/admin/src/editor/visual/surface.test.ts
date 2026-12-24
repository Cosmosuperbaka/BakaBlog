// @vitest-environment happy-dom

import { TextSelection } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sourceSurface } from '../cm/surface.ts';
import { slashItems } from '../slash.ts';
import type { Active, Command, LinkRequest, Surface, SurfaceHost } from '../types.ts';
import { layoutMarkdown, readMarkdown } from './markdown.ts';
import { visualSurface } from './surface.ts';

// 原文块的小预览在 Worker 里渲染，测试环境没有 Worker。
vi.mock('../preview/fragments.ts', () => ({
	FragmentRenderer: class {
		render() {}
		dispose() {}
	},
}));

let surface: Surface;
let parent: HTMLElement;
let text = '';
let line = 0;
let now: Active;
let slash: string | null = null;
let link: LinkRequest | null = null;
const notify = vi.fn();
const opened = vi.fn<SurfaceHost['open']>();
const upload = vi.fn<SurfaceHost['upload']>();
const host: SurfaceHost = {
	attributes: { name: 'body' },
	placeholder: '写点什么',
	change: (value) => (text = value),
	cursor(at, active) {
		line = at;
		now = active;
	},
	slash: (state) => (slash = state ? state.query : null),
	slashMove() {},
	slashAccept() {},
	link: (request) => (link = request),
	open: opened,
	preview() {},
	upload,
	notify,
	context: () => ({}),
};

beforeEach(() => {
	parent = document.body.appendChild(document.createElement('div'));
	// happy-dom 不排版，坐标一律给零。
	Range.prototype.getClientRects = () => [new DOMRect()] as unknown as DOMRectList;
	notify.mockClear();
	opened.mockClear();
	upload.mockReset();
	slash = link = null;
});
afterEach(() => {
	surface.destroy();
	parent.remove();
});

function open(source: string) {
	text = source;
	surface = visualSurface(parent, source, host);
}
/** 编辑面不把视图交出来，建立时记下，用来模拟键入。 */
function view() {
	const found = views.at(-1);
	if (!found) throw new Error('没有编辑面');
	return found;
}
const views = vi.hoisted((): EditorView[] => []);
vi.mock('prosemirror-view', async (original) => {
	const actual = await original<typeof import('prosemirror-view')>();
	return {
		...actual,
		EditorView: class extends actual.EditorView {
			constructor(...args: ConstructorParameters<typeof actual.EditorView>) {
				super(...args);
				views.push(this);
			}
		},
	};
});

function type(value: string) {
	for (const char of value) {
		const target = view();
		const { from, to } = target.state.selection;
		const handled = target.someProp('handleTextInput', (handle) =>
			handle(target, from, to, char, () => target.state.tr.insertText(char, from, to)),
		);
		if (!handled) target.dispatch(target.state.tr.insertText(char, from, to));
	}
}
function press(key: string, modifiers: KeyboardEventInit = {}) {
	const target = view();
	target.someProp('handleKeyDown', (handle) =>
		handle(target, new KeyboardEvent('keydown', { key, ...modifiers })),
	);
}

describe('边打边转换', () => {
	it.each([
		['## 标题', '## 标题'],
		['- 甲', '- 甲'],
		['3. 甲', '3. 甲'],
		['> 引用', '> 引用'],
		['- [x] 做完', '- [x] 做完'],
		['**重**的', '**重**的'],
		['有 `码` 和 *强*', '有 `码` 和 *强*'],
		['删~~掉~~', '删~~掉~~'],
		['==亮==', '==亮=='],
		['```ts 1', '```ts\n1\n```'],
		['> [!TIP]说明', '> [!TIP]\n> 说明'],
	])('打出 %s', (typed, expected) => {
		open('');
		type(typed);
		expect(text).toBe(expected);
	});

	it('独占一段的公式打完就成块，后面还有字的不算', () => {
		const kinds = () => view().state.doc.children.map(({ type }) => type.name);
		open('');
		type('$$E = mc^2$$');
		expect(text).toBe('$$E = mc^2$$');
		type('后文');
		expect(text).toBe('$$E = mc^2$$\n\n后文');
		expect(kinds()).toEqual(['raw', 'paragraph']);
		open('后文');
		type('$$a$$');
		expect(kinds()).toEqual(['paragraph']);
		expect(view().state.doc.textContent).toBe('$$a$$后文');
	});

	it('刚转换完按退格，还原成打的字', () => {
		open('');
		type('## ');
		expect(now.block).toBe('h2');
		press('Backspace');
		expect(now.block).toBe('paragraph');
		expect(view().state.doc.textContent).toBe('## ');
	});

	it('回车分出下一个列表项，空项再回车退出列表', () => {
		open('');
		type('- 甲');
		press('Enter');
		type('乙');
		press('Enter');
		press('Enter');
		type('段落');
		expect(text).toBe('- 甲\n- 乙\n\n段落');
	});
});

describe('段落里换行', () => {
	it('正文里 Shift+回车是硬换行；标题写不了，另起一段', () => {
		open('');
		type('甲');
		press('Enter', { shiftKey: true });
		type('乙');
		expect(text).toBe('甲\\\n乙');
		surface.set('');
		type('## 甲');
		press('Enter', { shiftKey: true });
		type('乙');
		expect(text).toBe('## 甲\n\n乙');
	});
});

describe('工具栏动作', () => {
	it.each<[Command, string]>([
		['h3', '### 字\n'],
		['ul', '- 字\n'],
		['ol', '1. 字\n'],
		['task', '- [ ] 字\n'],
		['quote', '> 字\n'],
		['codeBlock', '```\n字\n```\n'],
	])('%s 应用后亮起，再按一次还原', (command, expected) => {
		open('字\n');
		surface.run(command);
		expect(text).toBe(expected);
		if (command === 'h3') expect(now.block).toBe('h3');
		else expect(now.on.has(command)).toBe(true);
		surface.run('undo');
		expect(text).toBe('字\n');
		surface.run('redo');
		surface.run(command);
		expect(text).toBe('字\n');
	});

	it('链接改的是整条，清空地址就去掉', () => {
		open('看 [这里](https://example.com/a) 吧\n');
		surface.reveal(1);
		const target = view();
		const at = target.state.doc.textContent.indexOf('里') + 1;
		target.dispatch(target.state.tr.setSelection(TextSelection.create(target.state.doc, at)));
		surface.run('link');
		expect(link).toMatchObject({ href: 'https://example.com/a', needsText: false });
		link?.apply('https://example.com/b', '');
		expect(text).toBe('看 [这里](https://example.com/b) 吧\n');
		link?.apply('', '');
		expect(text).toBe('看 这里 吧\n');
	});

	it('填地址时标着那几个字，前面的正文变了也还是加在它们上面，收起后不留痕迹', () => {
		open('甲乙丙\n');
		const target = view();
		target.dispatch(target.state.tr.setSelection(TextSelection.create(target.state.doc, 2, 3)));
		surface.run('link');
		expect(parent.querySelector('.is-linking')?.textContent).toBe('乙');
		target.dispatch(target.state.tr.insertText('前面', 1));
		link?.apply('/about/', '');
		link?.done();
		expect(text).toBe('前面甲[乙](/about/)丙\n');
		expect(parent.querySelector('.is-linking')).toBeNull();
		surface.set('换了\n');
		expect(link?.at()).toBeNull();
	});

	it('单击链接只放光标，不离开这一页；按住 Ctrl 单击才打开', () => {
		open('看 [这里](/posts/a/) 吧\n');
		const anchor = parent.querySelector('a');
		const click = new MouseEvent('click', { bubbles: true, cancelable: true });
		anchor?.dispatchEvent(click);
		expect(click.defaultPrevented).toBe(true);
		const press = (init: MouseEventInit) => {
			const event = new MouseEvent('mouseup', init);
			Object.defineProperty(event, 'target', { value: anchor });
			return view().someProp('handleClick', (handle) => handle(view(), 3, event));
		};
		expect(press({})).toBeFalsy();
		expect(opened).not.toHaveBeenCalled();
		expect(press({ ctrlKey: true })).toBe(true);
		expect(opened).toHaveBeenCalledWith('/posts/a/');
	});
});

describe('斜杠菜单', () => {
	it('段首的斜杠打开菜单并筛选，选中后换成对应的块', () => {
		open('');
		type('/bg');
		expect(slash).toBe('bg');
		const table = slashItems.find((item) => item.id === 'table');
		surface.pickSlash(table ?? null);
		expect(slash).toBeNull();
		expect(text).toMatch(/^\| .+\|\n\| -/);
		expect(text).not.toContain('/bg');
	});

	it('句子中间的斜杠只是一个字', () => {
		open('');
		type('甲/乙');
		expect(slash).toBeNull();
		expect(text).toBe('甲/乙');
	});
});

describe('图片', () => {
	const file = new File(['x'], '窗.png', { type: 'image/png' });

	it('传完落在光标所在段落之后，途中接着写不受影响', async () => {
		const gate = Promise.withResolvers<{ path: string }>();
		upload.mockReturnValue(gate.promise);
		open('甲\n\n乙\n');
		surface.uploadImages([file]);
		expect(parent.textContent).toContain('正在上传 窗.png');
		type('前');
		gate.resolve({ path: '/media/a.png' });
		await gate.promise;
		await Promise.resolve();
		expect(text).toBe('前甲\n\n![窗](/media/a.png)\n\n乙\n');
		expect(parent.textContent).not.toContain('正在上传');
	});

	it('没传上去时撤掉占位并说明原因，正文不变', async () => {
		upload.mockRejectedValue(new Error('太大'));
		open('甲\n');
		surface.uploadImages([file]);
		await vi.waitFor(() => expect(notify).toHaveBeenCalledWith('窗.png 没有传上去：太大'));
		expect(text).toBe('甲\n');
		expect(parent.textContent).not.toContain('正在上传');
	});

	it('拖进来的图片都传，拖别的文件说明放不了', () => {
		upload.mockReturnValue(new Promise(() => {}));
		open('甲\n');
		// 测试环境不排版，查不出鼠标落在哪个字上。
		view().posAtCoords = () => ({ pos: 1, inside: 0, affinity: 1 });
		const drop = (...files: File[]) => {
			const event = new Event('drop', { bubbles: true, cancelable: true });
			parent.dispatchEvent(
				Object.assign(event, {
					dataTransfer: { files, getData: () => '' },
					clientX: 0,
					clientY: 0,
				}),
			);
			return event.defaultPrevented;
		};
		const heic = new File(['x'], 'IMG_1.HEIC');
		expect(drop(new File(['x'], '说明.pdf', { type: 'application/pdf' }))).toBe(true);
		expect(notify).toHaveBeenCalledWith('正文里只能放图片。');
		expect(upload).not.toHaveBeenCalled();
		expect(drop(file, heic, new File(['x'], '说明.txt'))).toBe(true);
		expect(upload.mock.calls.map(([sent]) => sent)).toEqual([file, heic]);
	});
});

describe('粘贴', () => {
	const sheet =
		'<table><tr><td>月份</td><td>数目</td></tr><tr><td>七月</td><td align=right>12</td></tr></table>';
	const markdown = '| 月份 | 数目 |\n| --- | --: |\n| 七月 | 12 |';
	const snapshot = new File(['x'], 'image.png', { type: 'image/png' });
	function paste(types: Record<string, string>, ...files: File[]) {
		const clipboardData = { files, getData: (kind: string) => types[kind] ?? '' };
		const target = parent.querySelector('.cm-content') ?? parent;
		target.dispatchEvent(
			Object.assign(new Event('paste', { bubbles: true, cancelable: true }), { clipboardData }),
		);
	}

	it('从表格软件复制的格子变成表格，附带的快照不上传', () => {
		const types = { 'text/html': sheet, 'text/plain': '月份\t数目\r\n七月\t12' };
		open('甲\n\n乙\n');
		paste(types, snapshot);
		expect(text).toBe(`甲\n\n${markdown}\n\n乙\n`);
		surface.destroy();
		parent.replaceChildren();
		text = '';
		surface = sourceSurface(parent, '甲\n\n乙\n', host);
		surface.reveal(3);
		paste(types, snapshot);
		expect(text).toBe(`甲\n\n${markdown}\n\n乙\n`);
		expect(upload).not.toHaveBeenCalled();
	});

	it('夹着表格的一段内容，表格不和后面的字连成一块', () => {
		open('甲\n');
		paste({ 'text/html': `<p>说明</p>${sheet}`, 'text/plain': '说明' });
		expect(text).toBe(`说明\n\n${markdown}\n\n甲\n`);
	});

	it('只有图片时照常上传', () => {
		upload.mockReturnValue(new Promise(() => {}));
		open('甲\n');
		paste({ 'text/html': '<img src="https://example.com/a.png">' }, snapshot);
		expect(upload).toHaveBeenCalledOnce();
	});

	it('从 VS Code 复制的几行代码连同语言成为代码块，一行的当成普通文字，Markdown 照写法读', () => {
		const copy = (mode: string, plain: string) =>
			paste({
				'vscode-editor-data': JSON.stringify({ version: 1, mode }),
				'text/html': `<div style="white-space:pre">${plain}</div>`,
				'text/plain': plain,
			});
		open('');
		copy('typescript', 'if (a) {\n\tb();\n}\n');
		expect(text).toBe('```typescript\nif (a) {\n\tb();\n}\n```');
		copy('typescript', '\nc();\n');
		expect(text).toBe('```typescript\nif (a) {\n\tb();\n}\nc();\n\n```');
		surface.set('');
		copy('rust', 'a*b*c');
		expect(text).toBe('a\\*b\\*c');
		surface.set('');
		copy('markdown', '## 标题');
		expect(text).toBe('## 标题');
	});

	it('语言下拉认得简写，不认识的另添一项；选了别的才改正文', () => {
		open('```sh\na\n```\n\n```zig\nb\n```\n\n```txt\nc\n```\n');
		const chosen = () =>
			[...parent.querySelectorAll<HTMLSelectElement>('select.md-code-lang')].map(
				(select) => select.selectedOptions[0]?.textContent,
			);
		expect(chosen()).toEqual(['Shell', 'zig', '文本']);
		const zig = parent.querySelectorAll<HTMLSelectElement>('select.md-code-lang')[1];
		if (!zig) throw new Error('没有语言下拉');
		zig.value = 'rust';
		zig.dispatchEvent(new Event('change'));
		expect(text).toBe('```sh\na\n```\n\n```rust\nb\n```\n\n```txt\nc\n```\n');
		expect(chosen()).toEqual(['Shell', 'Rust', '文本']);
	});

	it('带不过来的图片不留下坏地址，说明有几张', () => {
		open('');
		paste({ 'text/html': '<p>前<img src="file:///C:/a.png">后</p>', 'text/plain': '前后' });
		expect(text).toBe('前后');
		expect(notify).toHaveBeenCalledWith(expect.stringContaining('有 1 张图'));
	});

	it('编辑器里自己复制的照原样，站内的图片与链接都在', () => {
		const own = '![窗](/media/a.png)\n\n[别的文章](/posts/x)';
		open(`${own}\n`);
		const { doc } = view().state;
		const { dom, text: plain } = view().serializeForClipboard(doc.slice(0, doc.content.size));
		surface.set('');
		paste({ 'text/html': dom.innerHTML, 'text/plain': plain });
		expect(text).toBe(own);
		expect(notify).not.toHaveBeenCalled();
	});
});

const source = `开头 *一段*。


* 松散

* 列表

\`\`\`ts
const a = 1;
const b = 2;
\`\`\`

:::note
指令块
:::

末段
`;

it('每个顶层块对得上它在正文里的行号，跳转与光标用同一套', () => {
	const read = readMarkdown(source);
	const { text: written, lines } = layoutMarkdown(read, read.doc);
	expect(written).toBe(source);
	const rows = source.split('\n');
	expect(lines.map((at) => rows[at - 1])).toEqual([
		'开头 *一段*。',
		'* 松散',
		'```ts',
		':::note',
		'末段',
	]);
	open(source);
	for (const at of [1, 4, 8, 9, 10, 13, 17]) {
		surface.reveal(at);
		if (at === 9 || at === 10 || at === 13) expect(line).toBe(at);
	}
	expect(line).toBe(17);
});

it('两种编辑面来回切换、移动光标都不改动正文，改一处只动那一块', () => {
	const change = vi.spyOn(host, 'change');
	for (const make of [visualSurface, sourceSurface, visualSurface]) {
		surface?.destroy();
		parent.replaceChildren();
		parent.remove();
		parent = document.body.appendChild(document.createElement('div'));
		surface = make(parent, source, host);
		surface.reveal(17);
	}
	expect(change).not.toHaveBeenCalled();
	type('改');
	expect(text).toBe(source.replace('末段', '改末段'));
	change.mockRestore();
});

it('外面整篇替换正文时不再报回来，撤销也回不到旧正文', () => {
	open('旧\n');
	const change = vi.spyOn(host, 'change');
	surface.set('新\n');
	surface.run('undo');
	expect(change).not.toHaveBeenCalled();
	expect(view().state.doc.textContent).toBe('新');
	change.mockRestore();
});
