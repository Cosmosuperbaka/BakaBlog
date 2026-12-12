/**
 * 把编辑区的各项能力拼成 CodeMirror 的扩展。页面相关的动作（保存、切换预览、上传）通过 hooks 传进来，
 * 取的是调用时的最新值，所以属性变化后不必重建编辑器。
 */

import { defaultKeymap, history, historyKeymap, redo, undo } from '@codemirror/commands';
import { deleteMarkupBackward } from '@codemirror/lang-markdown';
import { indentUnit } from '@codemirror/language';
import { openSearchPanel, search, searchKeymap } from '@codemirror/search';
import { Compartment, EditorState, type Extension, Prec } from '@codemirror/state';
import {
	drawSelection,
	dropCursor,
	EditorView,
	highlightActiveLineGutter,
	keymap,
	lineNumbers,
	placeholder,
} from '@codemirror/view';
import { keys } from '../shortcuts.ts';
import { blockDecorations } from './blocks.ts';
import {
	insertFootnote,
	insertLink,
	linkForPaste,
	moveCell,
	setHeading,
	templateCommand,
	toggleInline,
	toggleLines,
	wrapSelectionFilter,
} from './commands.ts';
import { issueGutter } from './issues.ts';
import { gardenMarkdown } from './language.ts';
import { enterMarkup, indentListItem, outdentListItem, renumberFilter } from './lists.ts';
import { type SlashHost, slashMenu } from './slash-trigger.ts';
import { gardenHighlight, gardenTheme, phrasesZh } from './theme.ts';
import { pendingField, startUploads, type UploadResult } from './upload.ts';

export interface EditorHooks {
	compact: boolean;
	change(view: EditorView, docChanged: boolean): void;
	save(): void;
	togglePreview(): void;
	toggleFocus(): void;
	openHelp(): void;
	issueClick(line: number): void;
	upload(): ((file: File) => Promise<UploadResult>) | undefined;
	notify(message: string, tone?: 'error' | 'info'): void;
	slash: SlashHost;
}

export const placeholderSlot = new Compartment();

const isImage = (file: File) => file.type.startsWith('image/');

function imageFiles(list: FileList | null | undefined): File[] {
	return list ? [...list].filter(isImage) : [];
}

export const formatCommands = {
	bold: toggleInline('**'),
	italic: toggleInline('*'),
	strike: toggleInline('~~'),
	code: toggleInline('`'),
	mark: toggleInline('=='),
	link: insertLink,
	h2: setHeading(2),
	h3: setHeading(3),
	h4: setHeading(4),
	paragraph: setHeading(0),
	ul: toggleLines('ul'),
	ol: toggleLines('ol'),
	task: toggleLines('task'),
	quote: toggleLines('quote'),
	codeBlock: templateCommand('```⟨ts⟩\n\n```', true),
	table: templateCommand('| ⟨表头⟩ | 表头 |\n| --- | --- |\n|  |  |', true),
	math: templateCommand('$$\n⟨E = mc^2⟩\n$$', true),
	hr: templateCommand('---\n', true),
	footnote: insertFootnote,
	undo: (view: EditorView) => undo(view),
	redo: (view: EditorView) => redo(view),
};

export function createExtensions(hooks: EditorHooks, hint: string): Extension[] {
	const run = (fn: () => void) => () => {
		fn();
		return true;
	};
	const markdownKeys = Prec.high(
		keymap.of([
			{ key: 'Enter', run: enterMarkup },
			{ key: 'Backspace', run: deleteMarkupBackward },
			{ key: 'Tab', run: (t) => moveCell(1)(t) || indentListItem(t) || inListOnly(t.state) },
			{
				key: 'Shift-Tab',
				run: (t) => moveCell(-1)(t) || outdentListItem(t) || inListOnly(t.state),
			},
			{ key: keys.bold, run: formatCommands.bold },
			{ key: keys.italic, run: formatCommands.italic },
			{ key: keys.strike, run: formatCommands.strike },
			{ key: keys.code, run: formatCommands.code },
			{ key: keys.mark, run: formatCommands.mark },
			{ key: keys.link, run: formatCommands.link },
			{ key: keys.h2, run: formatCommands.h2 },
			{ key: keys.h3, run: formatCommands.h3 },
			{ key: keys.h4, run: formatCommands.h4 },
			{ key: keys.paragraph, run: formatCommands.paragraph },
			{ key: keys.ul, run: formatCommands.ul },
			{ key: keys.ol, run: formatCommands.ol },
			{ key: keys.task, run: formatCommands.task },
			{ key: keys.quote, run: formatCommands.quote },
			{ key: keys.codeBlock, run: formatCommands.codeBlock },
			{ key: keys.footnote, run: formatCommands.footnote },
			{ key: keys.save, run: run(hooks.save), preventDefault: true },
			{ key: keys.preview, run: run(hooks.togglePreview), preventDefault: true },
			{ key: keys.focus, run: run(hooks.toggleFocus), preventDefault: true },
			{ key: keys.help, run: run(hooks.openHelp), preventDefault: true },
			{ key: keys.replace, run: openSearchPanel, preventDefault: true },
		]),
	);

	const dom = EditorView.domEventHandlers({
		paste(event, view) {
			const files = imageFiles(event.clipboardData?.files);
			if (files.length) {
				event.preventDefault();
				const upload = hooks.upload();
				if (!upload) {
					hooks.notify('这里不能直接粘贴图片，请用媒体库插入。');
					return true;
				}
				const { from, to } = view.state.selection.main;
				if (to > from) view.dispatch({ changes: { from, to }, userEvent: 'delete' });
				startUploads(view, files, from, upload, (name, reason) =>
					hooks.notify(`${name} 没有传上去：${reason}`, 'error'),
				);
				return true;
			}
			const text = event.clipboardData?.getData('text/plain') ?? '';
			const main = view.state.selection.main;
			const link = linkForPaste(view.state.sliceDoc(main.from, main.to), text);
			if (!link || view.state.selection.ranges.length > 1) return false;
			event.preventDefault();
			view.dispatch({
				changes: { from: main.from, to: main.to, insert: link },
				selection: { anchor: main.from + link.length },
				userEvent: 'input.paste',
				scrollIntoView: true,
			});
			return true;
		},
		drop(event, view) {
			const files = imageFiles(event.dataTransfer?.files);
			if (!files.length) return false;
			event.preventDefault();
			const upload = hooks.upload();
			if (!upload) {
				hooks.notify('这里不能直接放入图片，请用媒体库插入。');
				return true;
			}
			const pos =
				view.posAtCoords({ x: event.clientX, y: event.clientY }) ?? view.state.selection.main.head;
			startUploads(view, files, pos, upload, (name, reason) =>
				hooks.notify(`${name} 没有传上去：${reason}`, 'error'),
			);
			return true;
		},
	});

	return [
		history(),
		drawSelection(),
		dropCursor(),
		EditorView.lineWrapping,
		EditorState.allowMultipleSelections.of(true),
		EditorState.phrases.of(phrasesZh),
		indentUnit.of('  '),
		...(hooks.compact
			? []
			: [lineNumbers(), highlightActiveLineGutter(), issueGutter(hooks.issueClick)]),
		gardenMarkdown(),
		gardenHighlight,
		gardenTheme,
		blockDecorations,
		pendingField,
		slashMenu(hooks.slash),
		search({ top: true }),
		placeholderSlot.of(placeholder(hint)),
		EditorState.transactionFilter.of(renumberFilter),
		EditorState.transactionFilter.of(wrapSelectionFilter),
		markdownKeys,
		keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap]),
		dom,
		EditorView.contentAttributes.of({ 'aria-label': '正文', lang: 'zh-CN', spellcheck: 'false' }),
		EditorView.updateListener.of((update) => {
			if (update.docChanged || update.selectionSet) hooks.change(update.view, update.docChanged);
		}),
	];
}

/** 列表里的 Tab 即使缩不进去也吃掉，免得焦点跳出编辑区；列表外不拦，保留用 Tab 离开编辑区的能力。 */
function inListOnly(state: EditorState) {
	const line = state.doc.lineAt(state.selection.main.head);
	return /^\s*(?:>\s?)*\s*(?:[-*+]|\d{1,9}[.)])(?:\s|$)/.test(line.text);
}
