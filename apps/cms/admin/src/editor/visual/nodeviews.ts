/**
 * 可视编辑里带控件的块：代码块的语言与文件名、图片的替代文字与图注、提示框的类型与标题、
 * 任务的勾选框，以及原文块的源码与预览。类名沿用前台正文的，样式直接取自同一份 prose.css。
 */
import { aliases, type Language, languageNames } from '@bakablog/markdown/languages';
import type { Node } from 'prosemirror-model';
import { TextSelection } from 'prosemirror-state';
import type { EditorView, NodeView, ViewMutationRecord } from 'prosemirror-view';
import type { FragmentRenderer } from '../preview/fragments.ts';
import { applyPatch } from '../preview/patch.ts';
import { proseRoot } from '../preview/shadow.ts';
import type { SurfaceHost } from '../types.ts';
import { type CalloutKind, calloutKinds, calloutNames, schema } from './schema.ts';

type Position = () => number | undefined;

function element<Tag extends keyof HTMLElementTagNameMap>(
	tag: Tag,
	attributes: Record<string, string> = {},
	children: (HTMLElement | string)[] = [],
) {
	const node = document.createElement(tag);
	for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
	node.append(...children);
	return node;
}

/** 控件里的键盘、鼠标与选区都归控件自己，编辑器只管 contentDOM。 */
abstract class ControlView implements NodeView {
	abstract dom: HTMLElement;
	contentDOM?: HTMLElement;
	protected node: Node;
	protected readonly view: EditorView;
	protected readonly position: Position;

	constructor(node: Node, view: EditorView, position: Position) {
		this.node = node;
		this.view = view;
		this.position = position;
	}
	protected set(name: string, value: unknown) {
		const at = this.position();
		if (at === undefined || this.node.attrs[name] === value) return;
		this.view.dispatch(this.view.state.tr.setNodeAttribute(at, name, value));
	}
	/** 单行输入：每次输入都写回属性，回车把光标交还正文。 */
	protected input(name: string, label: string, className: string, clean = (text: string) => text) {
		const input = element('input', {
			type: 'text',
			class: className,
			placeholder: label,
			'aria-label': label,
			autocomplete: 'off',
		});
		input.value = this.node.attrs[name];
		input.addEventListener('input', () => {
			const value = clean(input.value);
			if (value !== input.value) input.value = value;
			this.set(name, value);
		});
		input.addEventListener('keydown', (event) => {
			if (event.key !== 'Enter' || event.isComposing) return;
			event.preventDefault();
			this.leave();
		});
		return input;
	}
	protected leave() {
		const at = this.position();
		if (at === undefined) return;
		const { state } = this.view;
		const inside = this.contentDOM ? at + 1 : at + this.node.nodeSize;
		const target = TextSelection.near(state.doc.resolve(inside), 1);
		this.view.dispatch(state.tr.setSelection(target));
		this.view.focus();
	}
	protected refresh(input: HTMLInputElement | HTMLSelectElement, value: string) {
		if (input.value !== value) input.value = value;
	}
	stopEvent(event: Event) {
		const target = event.target as HTMLElement;
		return target !== this.dom && !this.contentDOM?.contains(target) && this.isControl(target);
	}
	protected isControl(target: HTMLElement) {
		return target.closest('input, select, button') !== null;
	}
	ignoreMutation(mutation: ViewMutationRecord) {
		return !this.contentDOM?.contains(mutation.target);
	}
	abstract update(node: Node): boolean;
}

const languages: [string, string][] = [
	['', '文本'],
	...Object.entries(languageNames),
	['mermaid', '流程图'],
];

class CodeView extends ControlView {
	dom: HTMLElement;
	override contentDOM: HTMLElement;
	private readonly select: HTMLSelectElement;
	private readonly title: HTMLInputElement;

	constructor(node: Node, view: EditorView, position: Position) {
		super(node, view, position);
		this.select = element('select', { class: 'md-code-lang', 'aria-label': '代码语言' });
		this.select.addEventListener('change', () => this.set('lang', this.select.value));
		// 文件名写在双引号里，里面不能再有双引号。
		this.title = this.input('title', '文件名（可不填）', 'md-code-title', (text) =>
			text.replaceAll('"', ''),
		);
		this.contentDOM = element('code', { spellcheck: 'false' });
		this.dom = element('div', { class: 'md-code' }, [
			element('div', { class: 'md-code-head', contenteditable: 'false' }, [
				this.select,
				this.title,
			]),
			element('pre', {}, [this.contentDOM]),
		]);
		this.sync();
	}
	private sync() {
		const lang: string = this.node.attrs.lang;
		const known = languages.some(([value]) => value === lang);
		const alias = aliases.get(lang);
		this.select.replaceChildren(
			...languages.map(([value, name]) => element('option', { value }, [name])),
			// 围栏上写的简写或不认识的语言照原样留着，选了别的才换掉。
			...(known
				? []
				: [element('option', { value: lang }, [alias ? languageNames[alias as Language] : lang])]),
		);
		this.select.value = lang;
		this.refresh(this.title, this.node.attrs.title);
	}
	update(node: Node) {
		if (node.type !== this.node.type) return false;
		const changed = !node.hasMarkup(this.node.type, this.node.attrs);
		this.node = node;
		if (changed) this.sync();
		return true;
	}
}

class FigureView extends ControlView {
	dom: HTMLElement;
	private readonly image: HTMLImageElement;
	private readonly missing: HTMLElement;
	private readonly alt: HTMLInputElement;
	private readonly title: HTMLInputElement;

	constructor(node: Node, view: EditorView, position: Position) {
		super(node, view, position);
		this.image = element('img', { draggable: 'false' });
		this.missing = element('p', { class: 'missing', hidden: '' });
		this.image.addEventListener('error', () => {
			this.missing.textContent = `这张图在后台显示不出来：${this.node.attrs.src}`;
			this.missing.hidden = false;
			this.image.hidden = true;
		});
		this.title = this.input('title', '图注（可不填）', 'caption');
		this.alt = this.input('alt', '替代文字：图片看不到时读出的一句话', 'alt');
		this.dom = element('figure', { class: 'md-figure', contenteditable: 'false' }, [
			this.image,
			this.missing,
			element('figcaption', {}, [this.title, this.alt]),
		]);
		this.sync();
	}
	private sync() {
		const { src, alt, title } = this.node.attrs;
		if (this.image.getAttribute('src') !== src) {
			this.image.hidden = false;
			this.missing.hidden = true;
			this.image.src = src;
		}
		this.image.alt = alt;
		this.refresh(this.alt, alt);
		this.refresh(this.title, title);
	}
	update(node: Node) {
		if (node.type !== this.node.type) return false;
		this.node = node;
		this.sync();
		return true;
	}
}

class CalloutView extends ControlView {
	dom: HTMLElement;
	override contentDOM: HTMLElement;
	private readonly select: HTMLSelectElement;
	private readonly title: HTMLInputElement;

	constructor(node: Node, view: EditorView, position: Position) {
		super(node, view, position);
		this.select = element(
			'select',
			{ 'aria-label': '提示框类型' },
			calloutKinds.map((kind) => element('option', { value: kind }, [calloutNames[kind]])),
		);
		this.select.addEventListener('change', () =>
			this.set('kind', this.select.value as CalloutKind),
		);
		this.title = this.input('title', '标题（不填就用类型名）', 'title');
		this.contentDOM = element('div', { class: 'md-callout-body' });
		this.dom = element('aside', { class: 'md-callout' }, [
			element('div', { class: 'md-callout-title', contenteditable: 'false' }, [
				this.select,
				this.title,
			]),
			this.contentDOM,
		]);
		this.sync();
	}
	private sync() {
		this.dom.dataset.kind = this.node.attrs.kind;
		this.refresh(this.select, this.node.attrs.kind);
		this.refresh(this.title, this.node.attrs.title);
	}
	update(node: Node) {
		if (node.type !== this.node.type) return false;
		this.node = node;
		this.sync();
		return true;
	}
}

class ItemView extends ControlView {
	dom: HTMLElement;
	override contentDOM: HTMLElement;
	private readonly box: HTMLInputElement | null = null;

	constructor(node: Node, view: EditorView, position: Position) {
		super(node, view, position);
		if (node.attrs.checked === null) {
			this.dom = this.contentDOM = element('li');
			return;
		}
		const box = element('input', {
			type: 'checkbox',
			contenteditable: 'false',
			'aria-label': '完成',
		});
		box.addEventListener('change', () => this.set('checked', box.checked));
		this.box = box;
		this.contentDOM = element('div');
		this.dom = element('li', { class: 'md-task' }, [box, this.contentDOM]);
		this.sync();
	}
	private sync() {
		if (!this.box) return;
		this.box.checked = this.node.attrs.checked;
		this.dom.toggleAttribute('data-checked', this.node.attrs.checked);
	}
	update(node: Node) {
		if (node.type !== this.node.type || (node.attrs.checked === null) !== (this.box === null))
			return false;
		this.node = node;
		this.sync();
		return true;
	}
}

/**
 * 原文块：平时显示排好版的样子，点进去（光标落在里面）时上面是 Markdown 原文、下面是预览。
 * 画不出东西的写法（脚注的注释、HTML 注释）一直显示原文。是否在编辑由插件加的 is-editing 类决定。
 */
class RawView extends ControlView {
	dom: HTMLElement;
	override contentDOM: HTMLElement;
	private readonly host: HTMLElement;
	private readonly renderer: FragmentRenderer;
	private readonly context: SurfaceHost['context'];
	private cancel: (() => void) | undefined;
	private timer: ReturnType<typeof setTimeout> | undefined;

	constructor(
		node: Node,
		view: EditorView,
		position: Position,
		renderer: FragmentRenderer,
		context: SurfaceHost['context'],
	) {
		super(node, view, position);
		this.renderer = renderer;
		this.context = context;
		this.contentDOM = element('code', { spellcheck: 'false' });
		this.host = element('div', { class: 'view', contenteditable: 'false', title: '点按编辑原文' });
		this.host.addEventListener('mousedown', (event) => {
			event.preventDefault();
			const at = this.position();
			if (at === undefined) return;
			const { state } = this.view;
			const end = state.doc.resolve(at + 1 + this.node.content.size);
			this.view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, end.pos)));
			this.view.focus();
		});
		this.dom = element('div', { class: 'md-raw is-bare' }, [
			element('span', { class: 'mark', contenteditable: 'false' }, ['Markdown 原文']),
			element('pre', {}, [this.contentDOM]),
			this.host,
		]);
		this.draw();
	}
	private draw() {
		this.cancel?.();
		this.cancel = this.renderer.render(this.node.textContent, this.context(), (html) => {
			const shown = html !== null && html.trim() !== '';
			this.dom.classList.toggle('is-bare', !shown);
			if (shown) applyPatch(proseRoot(this.host, 'fragment').article, html);
		});
	}
	override stopEvent(event: Event) {
		return this.host.contains(event.target as HTMLElement);
	}
	override ignoreMutation(mutation: ViewMutationRecord) {
		// is-bare 由这里自己增减，不是正文的改动。
		return !this.contentDOM.contains(mutation.target);
	}
	update(node: Node) {
		if (node.type !== this.node.type) return false;
		const changed = node.textContent !== this.node.textContent;
		this.node = node;
		if (changed) {
			clearTimeout(this.timer);
			this.timer = setTimeout(() => this.draw(), 300);
		}
		return true;
	}
	destroy() {
		clearTimeout(this.timer);
		this.cancel?.();
	}
}

export function nodeViews(renderer: FragmentRenderer, context: SurfaceHost['context']) {
	return {
		[schema.nodes.code_block.name]: (node: Node, view: EditorView, position: Position) =>
			new CodeView(node, view, position),
		[schema.nodes.figure.name]: (node: Node, view: EditorView, position: Position) =>
			new FigureView(node, view, position),
		[schema.nodes.callout.name]: (node: Node, view: EditorView, position: Position) =>
			new CalloutView(node, view, position),
		[schema.nodes.list_item.name]: (node: Node, view: EditorView, position: Position) =>
			new ItemView(node, view, position),
		[schema.nodes.raw.name]: (node: Node, view: EditorView, position: Position) =>
			new RawView(node, view, position, renderer, context),
	};
}
