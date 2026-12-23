/** 可视模式的编辑面：文档与 Markdown 之间的往返、斜杠菜单、图片上传、检查标记都在这里接起来。 */
import type { LintIssue } from '@bakablog/contract';
import {
	chainCommands,
	createParagraphNear,
	exitCode,
	liftEmptyBlock,
	newlineInCode,
	pcBaseKeymap,
	setBlockType,
	splitBlock,
} from 'prosemirror-commands';
import { dropCursor } from 'prosemirror-dropcursor';
import { gapCursor } from 'prosemirror-gapcursor';
import { history, redo, undo } from 'prosemirror-history';
import { undoInputRule } from 'prosemirror-inputrules';
import { keymap } from 'prosemirror-keymap';
import { type Node, Slice } from 'prosemirror-model';
import { liftListItem } from 'prosemirror-schema-list';
import {
	type Command as Action,
	EditorState,
	NodeSelection,
	Plugin,
	PluginKey,
	Selection,
	TextSelection,
	type Transaction,
} from 'prosemirror-state';
import { Decoration, DecorationSet, EditorView } from 'prosemirror-view';
import { nextFootnote } from '../cm/commands.ts';
import { levelName, sortIssues } from '../cm/issues.ts';
import { mapPending, type Pending } from '../cm/upload.ts';
import { linkFromPaste } from '../link.ts';
import { FragmentRenderer } from '../preview/fragments.ts';
import { keys } from '../shortcuts.ts';
import type { SlashItem } from '../slash.ts';
import type { Command, PickedImage, Surface, SurfaceHost } from '../types.ts';
import {
	actions,
	active,
	backspaceRaw,
	enterRaw,
	hardBreak,
	indent,
	insertBlocks,
	insertTemplate,
	leaveWrap,
	outdent,
	splitItem,
} from './commands.ts';
import { rules } from './input-rules.ts';
import { layoutMarkdown, readMarkdown, writeMarkdown } from './markdown.ts';
import { nodeViews } from './nodeviews.ts';
import { schema } from './schema.ts';

const { nodes, marks } = schema;

/* ── 斜杠菜单 ───────────────────────────────────────── */

interface SlashState {
	from: number;
	query: string;
}
const slashKey = new PluginKey<SlashState | null>('slash');
const triggers = new Set(['/', '、']);

function slashPlugin(host: SurfaceHost) {
	return new Plugin<SlashState | null>({
		key: slashKey,
		state: {
			init: () => null,
			apply(tr, value) {
				const meta = tr.getMeta(slashKey) as { open: number } | 'close' | undefined;
				if (meta === 'close') return null;
				const from = typeof meta === 'object' ? meta.open : value && tr.mapping.map(value.from);
				if (from === null || from === undefined) return null;
				const { $head, empty, head } = tr.selection;
				if (!empty || head <= from || from < $head.start()) return null;
				const text = $head.parent.textBetween(from - $head.start(), $head.parentOffset, '', ' ');
				// 输入法组字时拼音之间可能夹着分隔用的撇号。
				const query = text.slice(1).replaceAll("'", '');
				if (!triggers.has(text[0] ?? '') || /\s/.test(query) || query.length > 24) return null;
				return { from, query };
			},
		},
		props: {
			handleTextInput(view, from, to, text) {
				const { $from } = view.state.selection;
				if (!triggers.has(text) || $from.parent.type !== nodes.paragraph) return false;
				if ($from.parent.textBetween(0, from - $from.start(), '', '￼').trim()) return false;
				view.dispatch(view.state.tr.insertText(text, from, to).setMeta(slashKey, { open: from }));
				return true;
			},
			handleKeyDown(view, event) {
				if (!slashKey.getState(view.state) || event.isComposing) return false;
				if (event.key === 'ArrowDown') host.slashMove(1);
				else if (event.key === 'ArrowUp') host.slashMove(-1);
				else if (event.key === 'Enter' || event.key === 'Tab') host.slashAccept();
				else if (event.key === 'Escape') view.dispatch(view.state.tr.setMeta(slashKey, 'close'));
				else return false;
				return true;
			},
		},
		view: () => ({
			update(view, previous) {
				const now = slashKey.getState(view.state) ?? null;
				if (now === (slashKey.getState(previous) ?? null)) return;
				host.slash(now && { query: now.query, at: () => view.coordsAtPos(now.from) });
			},
		}),
	});
}

/* ── 正在填链接的字 ─────────────────────────────────── */

interface Span {
	from: number;
	to: number;
}
const linkKey = new PluginKey<Span | null>('link');

/** 焦点移进链接框以后选区就看不见了，用装饰标出是哪几个字；这时正文别处有改动，位置也跟着走。 */
const linkPlugin = new Plugin<Span | null>({
	key: linkKey,
	state: {
		init: () => null,
		apply(tr, span) {
			const meta = tr.getMeta(linkKey) as Span | 'close' | undefined;
			if (meta) return meta === 'close' ? null : meta;
			if (!span) return null;
			const from = tr.mapping.map(span.from, 1);
			return { from, to: Math.max(from, tr.mapping.map(span.to, -1)) };
		},
	},
	props: {
		decorations(state) {
			const span = linkKey.getState(state);
			if (!span || span.from === span.to) return null;
			return DecorationSet.create(state.doc, [
				Decoration.inline(span.from, span.to, { class: 'is-linking' }),
			]);
		},
	},
});

const linkUnder = ({ target }: Event) =>
	target instanceof Element ? target.closest('a[href]')?.getAttribute('href') : null;

/* ── 上传占位 ───────────────────────────────────────── */

type PendingMeta = { add: readonly Pending[] } | { finish: number };
const pendingKey = new PluginKey<readonly Pending[]>('pending');

const pendingPlugin = new Plugin<readonly Pending[]>({
	key: pendingKey,
	state: {
		init: () => [],
		apply(tr, list) {
			const meta = tr.getMeta(pendingKey) as PendingMeta | undefined;
			const finishing = meta && 'finish' in meta ? meta.finish : null;
			if (!tr.docChanged && !meta) return list;
			const mapped = mapPending(
				list,
				{ mapPos: (pos, side) => tr.mapping.map(pos, side) },
				finishing,
			);
			return meta && 'add' in meta ? [...mapped, ...meta.add] : mapped;
		},
	},
	props: {
		decorations(state) {
			const list = pendingKey.getState(state) ?? [];
			return DecorationSet.create(
				state.doc,
				list.map((item) =>
					Decoration.widget(
						item.pos,
						() => {
							const note = document.createElement('p');
							note.className = 'uploading';
							note.setAttribute('role', 'status');
							note.textContent = `正在上传 ${item.name}`;
							return note;
						},
						{ key: `upload-${item.id}`, side: item.id },
					),
				),
			);
		},
	},
});

/** 图片落在哪两个块之间：空段落落在它前面，留着它接着写；其余落在这一段后面。 */
function gapAt(doc: Node, pos: number) {
	const $pos = doc.resolve(Math.min(pos, doc.content.size));
	if ($pos.depth === 0) return $pos.pos;
	const first =
		$pos.node($pos.depth - 1).type === nodes.list_item && $pos.index($pos.depth - 1) === 0;
	return $pos.parent.content.size === 0 && !first
		? $pos.before($pos.depth)
		: $pos.after($pos.depth);
}

const imageNode = (image: PickedImage, name = '') =>
	nodes.figure.create({
		src: image.path,
		alt: image.alt ?? name.replace(/\.[^.]+$/, ''),
	});

const imagesIn = (list: FileList | null | undefined) =>
	list ? [...list].filter((file) => file.type.startsWith('image/')) : [];

/* ── 检查标记 ───────────────────────────────────────── */

const issueKey = new PluginKey<DecorationSet>('issues');
const issuePlugin = new Plugin<DecorationSet>({
	key: issueKey,
	state: {
		init: () => DecorationSet.empty,
		apply: (tr, value) =>
			(tr.getMeta(issueKey) as DecorationSet | undefined) ?? value.map(tr.mapping, tr.doc),
	},
	props: { decorations: (state) => issueKey.getState(state) },
});

/* ── 随光标与内容变化的外观 ─────────────────────────── */

const appearance = (host: SurfaceHost) =>
	new Plugin({
		props: {
			decorations(state) {
				const { doc, selection } = state;
				const list: Decoration[] = [];
				const only = doc.childCount === 1 ? doc.firstChild : null;
				if (only?.type === nodes.paragraph && only.content.size === 0)
					list.push(
						Decoration.node(0, doc.content.size, {
							class: 'is-empty',
							'data-placeholder': host.placeholder,
						}),
					);
				doc.nodesBetween(selection.from, selection.to, (node, pos) => {
					if (node.type === nodes.raw && !(selection instanceof NodeSelection))
						list.push(Decoration.node(pos, pos + node.nodeSize, { class: 'is-editing' }));
				});
				return DecorationSet.create(doc, list);
			},
		},
	});

/* ── 键盘 ───────────────────────────────────────────── */

/** 围栏后直接按回车也变成代码块。 */
const fence: Action = (state, dispatch) => {
	const { $from, empty } = state.selection;
	const match = /^```([\w+#-]*)$/.exec($from.parent.textContent);
	if (!empty || !match || $from.parent.type !== nodes.paragraph) return false;
	if (dispatch) {
		const tr = state.tr.delete($from.start(), $from.end());
		tr.setBlockType(tr.selection.from, tr.selection.from, nodes.code_block, {
			lang: match[1] ?? '',
		});
		dispatch(tr.scrollIntoView());
	}
	return true;
};

/** 块首按退格：标题与空的代码、原文块先退回正文，列表项先去掉勾选框再退出列表。 */
const unwrapStart: Action = (state, dispatch) => {
	const { $from, empty } = state.selection;
	if (!empty || $from.parentOffset > 0 || $from.depth === 0) return false;
	const { type, content } = $from.parent;
	if (type === nodes.heading || (type.spec.code && content.size === 0))
		return setBlockType(nodes.paragraph)(state, dispatch);
	const item = $from.depth > 1 ? $from.node(-1) : null;
	if (item?.type !== nodes.list_item || $from.index(-1) !== 0) return false;
	if (item.attrs.checked !== null) {
		dispatch?.(state.tr.setNodeAttribute($from.before(-1), 'checked', null));
		return true;
	}
	return liftListItem(nodes.list_item)(state, dispatch);
};

/** 文末是代码或原文块时，在最后一行按下方向键另起一段，不会被困在里面。 */
const leaveBottom: Action = (state, dispatch, view) => {
	const { $head, empty } = state.selection;
	if (!empty || !$head.parent.type.spec.code || $head.after() !== state.doc.content.size)
		return false;
	return view && !view.endOfTextblock('down') ? false : exitCode(state, dispatch);
};

/** 高亮这类没有对应格式的行内写法：选中的字两边各放一个分隔符，没选中就给一个样例。 */
const wrapLiteral =
	(delimiter: string, sample: string): Action =>
	(state, dispatch) => {
		const { from, to, empty, $from } = state.selection;
		if (!$from.parent.inlineContent || $from.parent.type.spec.code) return false;
		if (!dispatch) return true;
		const mark = () => nodes.raw_inline.create({ text: delimiter });
		const tr = state.tr;
		if (empty) tr.insertText(sample, from);
		const end = empty ? from + sample.length : to;
		tr.insert(end, mark()).insert(from, mark());
		dispatch(tr.setSelection(TextSelection.create(tr.doc, from + 1, end + 1)).scrollIntoView());
		return true;
	};

/* ── 粘贴 ───────────────────────────────────────────── */

/** 粘进来的纯文字按 Markdown 理解；按住 Shift 粘贴时照字面放。 */
function parsePasted(text: string, plain: boolean) {
	if (plain) return null;
	const { doc } = readMarkdown(text.replace(/\r\n?/g, '\n'));
	const open = (node: Node | null) => (node?.type === nodes.paragraph ? 1 : 0);
	return new Slice(doc.content, open(doc.firstChild), open(doc.lastChild));
}

/** 复制到别处时给 Markdown；只选了一段里的几个字就给这几个字。 */
function copyText(slice: Slice) {
	const only = slice.content.childCount === 1 ? slice.content.firstChild : null;
	if (!only || (only.isTextblock && slice.openStart > 0))
		return slice.content.textBetween(
			0,
			slice.content.size,
			'\n\n',
			(leaf) => leaf.attrs.text ?? '\n',
		);
	return writeMarkdown(null, nodes.doc.create(null, slice.content)).trimEnd();
}

/* ── 编辑面 ─────────────────────────────────────────── */

let uploads = 0;

export function visualSurface(parent: HTMLElement, text: string, host: SurfaceHost): Surface {
	const renderer = new FragmentRenderer();
	let source = readMarkdown(text);
	let layout = layoutMarkdown(source, source.doc);

	const upload = (files: readonly File[], at: number) => {
		const pos = gapAt(view.state.doc, at);
		const items = files.map((file) => ({ id: ++uploads, pos, name: file.name || '图片', file }));
		const add = items.map(({ file: _, ...item }) => item);
		view.dispatch(view.state.tr.setMeta(pendingKey, { add }));
		for (const { id, name, file } of items) {
			const finish = (image: PickedImage | null) => {
				if (view.isDestroyed) return;
				const slot = pendingKey.getState(view.state)?.find((item) => item.id === id);
				if (!slot) return;
				const tr = view.state.tr.setMeta(pendingKey, { finish: id });
				// 占位所在的块可能已经被改动，重新找一处能放图的缝。
				if (image) tr.insert(gapAt(tr.doc, slot.pos), imageNode(image, name));
				view.dispatch(tr);
			};
			host.upload(file).then(finish, (error: unknown) => {
				finish(null);
				const reason = error instanceof Error ? error.message : String(error);
				host.notify(`${name} 没有传上去：${reason}`);
			});
		}
	};

	const editLink = () => {
		const { state } = view;
		const { $from, empty } = state.selection;
		let { from, to } = state.selection;
		if ($from.parent.type.spec.code) return;
		const current =
			marks.link.isInSet($from.marks()) ??
			($from.nodeAfter ? marks.link.isInSet($from.nodeAfter.marks) : undefined);
		if (current && empty) {
			// 光标在链接里：整条链接一起改。
			let start = $from.start();
			$from.parent.forEach((child, offset) => {
				const at = start + offset;
				const linked = current.isInSet(child.marks);
				if (linked && at + child.nodeSize >= from && at <= to) {
					from = Math.min(from, at);
					to = Math.max(to, at + child.nodeSize);
				}
			});
			start = from;
		}
		const needsText = from === to;
		view.dispatch(state.tr.setMeta(linkKey, { from, to }));
		host.link({
			href: current?.attrs.href ?? '',
			needsText,
			at() {
				const span = linkKey.getState(view.state);
				if (!span) return null;
				const { left, top } = view.coordsAtPos(span.from, 1);
				return { left, top, bottom: view.coordsAtPos(span.to, -1).bottom };
			},
			apply(href, label) {
				const span = linkKey.getState(view.state);
				if (!span) return;
				const { from, to } = span;
				const tr = view.state.tr;
				if (needsText && href) {
					const shown = label || href;
					tr.insertText(shown, from).addMark(
						from,
						from + shown.length,
						marks.link.create({ href }),
					);
				} else {
					tr.removeMark(from, to, marks.link);
					if (href)
						tr.addMark(from, to, marks.link.create({ href, title: current?.attrs.title ?? '' }));
				}
				view.dispatch(tr.scrollIntoView());
			},
			done() {
				if (linkKey.getState(view.state)) view.dispatch(view.state.tr.setMeta(linkKey, 'close'));
			},
		});
	};

	const does = (work: () => void): Action => {
		return (_state, dispatch) => {
			if (dispatch) work();
			return true;
		};
	};

	const footnote: Action = (state, dispatch) => {
		if (!dispatch) return true;
		const id = nextFootnote(layout.text);
		const tr = state.tr.replaceSelectionWith(nodes.raw_inline.create({ text: `[^${id}]` }), false);
		const end = tr.doc.content.size;
		const lead = `[^${id}]: `;
		const note = '注释内容';
		tr.insert(end, nodes.raw.create(null, schema.text(lead + note)));
		const at = end + 1 + lead.length;
		dispatch(tr.setSelection(TextSelection.create(tr.doc, at, at + note.length)).scrollIntoView());
		return true;
	};

	const enter = chainCommands(
		fence,
		splitItem,
		leaveWrap,
		newlineInCode,
		createParagraphNear,
		liftEmptyBlock,
		splitBlock,
	);

	const state = (doc: Node) =>
		EditorState.create({
			doc,
			plugins: [
				slashPlugin(host),
				rules,
				keymap({
					[keys.bold]: actions.bold,
					[keys.italic]: actions.italic,
					[keys.strike]: actions.strike,
					[keys.code]: actions.code,
					[keys.mark]: wrapLiteral('==', '重点'),
					[keys.link]: does(editLink),
					[keys.h2]: actions.h2,
					[keys.h3]: actions.h3,
					[keys.h4]: actions.h4,
					[keys.paragraph]: actions.paragraph,
					[keys.ul]: actions.ul,
					[keys.ol]: actions.ol,
					[keys.task]: actions.task,
					[keys.quote]: actions.quote,
					[keys.codeBlock]: actions.codeBlock,
					[keys.footnote]: footnote,
					[keys.preview]: does(host.preview),
					[keys.undo]: undo,
					[keys.redo]: redo,
					'Mod-y': redo,
					Enter: enter,
					'Shift-Enter': chainCommands(hardBreak, enter),
					Tab: indent,
					'Shift-Tab': outdent,
					Backspace: chainCommands(undoInputRule, backspaceRaw, unwrapStart),
					ArrowUp: enterRaw(-1, 'line'),
					ArrowLeft: enterRaw(-1, 'char'),
					ArrowDown: chainCommands(enterRaw(1, 'line'), leaveBottom),
					ArrowRight: enterRaw(1, 'char'),
				}),
				keymap(pcBaseKeymap),
				history(),
				dropCursor({ class: 'drop-cursor', width: 2, color: 'var(--red)' }),
				gapCursor(),
				pendingPlugin,
				issuePlugin,
				linkPlugin,
				appearance(host),
			],
		});

	const report = () => host.cursor(currentLine(view.state, layout.lines), active(view.state));
	const attributes = {
		class: 'prose visual',
		lang: 'zh-CN',
		spellcheck: 'false',
		...host.attributes,
	};

	const view: EditorView = new EditorView(
		{ mount: parent },
		{
			state: state(source.doc),
			nodeViews: nodeViews(renderer, host.context),
			attributes,
			clipboardTextParser: (pasted, _context, plain) =>
				parsePasted(pasted, plain) as unknown as Slice,
			clipboardTextSerializer: copyText,
			handlePaste(_, event) {
				const files = imagesIn(event.clipboardData?.files);
				const selection = view.state.selection;
				if (files.length) {
					upload(files, selection.from);
					return true;
				}
				const { from, to, $from, $to } = selection;
				if (!$from.sameParent($to) || !$from.parent.type.allowsMarkType(marks.link)) return false;
				const href = linkFromPaste(
					view.state.doc.textBetween(from, to, '\n'),
					event.clipboardData?.getData('text/plain') ?? '',
				);
				if (href) view.dispatch(view.state.tr.addMark(from, to, marks.link.create({ href })));
				return !!href;
			},
			// 单击链接只放光标，按住 Ctrl（Mac 上是 ⌘）单击才打开。
			handleClick(_view, _pos, event) {
				const href = (event.ctrlKey || event.metaKey) && linkUnder(event);
				if (href) host.open(href);
				return !!href;
			},
			handleDOMEvents: {
				click(_view, event) {
					if (linkUnder(event)) event.preventDefault();
				},
			},
			handleDrop(_, event) {
				const files = imagesIn(event.dataTransfer?.files);
				if (!files.length) return false;
				const spot = view.posAtCoords({ left: event.clientX, top: event.clientY });
				upload(files, spot?.pos ?? view.state.selection.from);
				return true;
			},
			dispatchTransaction(tr: Transaction) {
				view.updateState(view.state.apply(tr));
				if (tr.docChanged) {
					layout = layoutMarkdown(source, view.state.doc);
					host.change(layout.text);
				}
				if (tr.docChanged || tr.selectionSet || tr.storedMarksSet) report();
			},
		},
	);
	report();

	const run = (action: Action) => action(view.state, view.dispatch, view);

	return {
		run(command: Command) {
			if (command === 'link') {
				editLink();
				return;
			}
			run(actions[command]);
			view.focus();
		},
		insertImage(image) {
			const { tr } = view.state;
			const at = insertBlocks(tr, [imageNode(image)]);
			tr.setSelection(Selection.near(tr.doc.resolve(Math.min(at + 1, tr.doc.content.size))));
			view.dispatch(tr.scrollIntoView());
			view.focus();
		},
		uploadImages: (files) => upload(files, view.state.selection.from),
		pickSlash(item) {
			const open = slashKey.getState(view.state);
			if (open)
				view.dispatch(
					view.state.tr.delete(open.from, view.state.selection.head).setMeta(slashKey, 'close'),
				);
			if (item) insertItem(item);
			view.focus();
		},
		closeSlash() {
			if (slashKey.getState(view.state)) view.dispatch(view.state.tr.setMeta(slashKey, 'close'));
		},
		describe: (extra) => view.setProps({ attributes: { ...attributes, ...extra } }),
		reveal(line) {
			const { doc, tr } = view.state;
			let index = layout.lines.findLastIndex((start) => start <= line);
			index = Math.max(0, Math.min(index, doc.childCount - 1));
			let at = 0;
			for (let i = 0; i < index; i++) at += doc.child(i).nodeSize;
			const block = doc.child(index);
			let inside = at + 1;
			if (block.type.spec.code) {
				// 代码的第一行是围栏，原文块没有。
				const skip = line - (layout.lines[index] ?? 1) - (block.type === nodes.code_block ? 1 : 0);
				const before = block.textContent.split('\n').slice(0, Math.max(0, skip));
				inside += Math.min(before.join('\n').length + (before.length ? 1 : 0), block.content.size);
			}
			view.dispatch(tr.setSelection(Selection.near(doc.resolve(inside))));
			view.focus();
			const dom = view.nodeDOM(at);
			if (dom instanceof HTMLElement) dom.scrollIntoView({ block: 'start', behavior: 'smooth' });
		},
		set(next) {
			source = readMarkdown(next);
			layout = layoutMarkdown(source, source.doc);
			view.updateState(state(source.doc));
			report();
		},
		setIssues(issues) {
			view.dispatch(
				view.state.tr
					.setMeta(issueKey, issueMarks(view.state.doc, layout.lines, issues))
					.setMeta('addToHistory', false),
			);
		},
		focus: () => view.focus(),
		destroy() {
			view.destroy();
			renderer.dispose();
		},
	};

	function insertItem(item: SlashItem) {
		const command = slashCommands[item.id];
		if (command) run(actions[command]);
		else if (item.id === 'footnote') run(footnote);
		else view.dispatch(insertTemplate(view.state.tr, item.template, !!item.block));
	}
}

/** 这几项有对应的块，直接变过去；其余按模板的 Markdown 放进来。 */
const slashCommands: Record<string, Exclude<Command, 'link'>> = {
	h2: 'h2',
	h3: 'h3',
	h4: 'h4',
	quote: 'quote',
	ul: 'ul',
	ol: 'ol',
	task: 'task',
	code: 'codeBlock',
	hr: 'rule',
};

function currentLine(state: EditorState, lines: readonly number[]) {
	const { $head } = state.selection;
	const line = lines[Math.min($head.index(0), lines.length - 1)] ?? 1;
	const { parent } = $head;
	if (!parent.type.spec.code || $head.depth !== 1) return line;
	const before = parent.textBetween(0, $head.parentOffset).split('\n').length - 1;
	return line + before + (parent.type === nodes.code_block ? 1 : 0);
}

function issueMarks(doc: Node, lines: readonly number[], issues: readonly LintIssue[]) {
	const list: Decoration[] = [];
	doc.forEach((block, at, index) => {
		const start = lines[index] ?? 1;
		const end = lines[index + 1] ?? Number.POSITIVE_INFINITY;
		const here = sortIssues(
			issues.filter(({ line }) => line !== null && line >= start && line < end),
		);
		const worst = here[0];
		if (!worst) return;
		list.push(
			Decoration.node(at, at + block.nodeSize, {
				class: 'has-issue',
				'data-level': worst.level,
				title: here.map((issue) => `${levelName[issue.level]}：${issue.message}`).join('\n'),
			}),
		);
	});
	return DecorationSet.create(doc, list);
}
