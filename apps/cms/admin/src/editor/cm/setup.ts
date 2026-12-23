/**
 * 把编辑区的各项能力拼成 CodeMirror 的扩展。页面相关的动作（保存、预览、上传）经 host 交出去。
 */

import { defaultKeymap, history, historyKeymap, redo, undo } from '@codemirror/commands';
import { deleteMarkupBackward } from '@codemirror/lang-markdown';
import { indentUnit } from '@codemirror/language';
import { openSearchPanel, search, searchKeymap } from '@codemirror/search';
import { EditorState, type Extension, Prec } from '@codemirror/state';
import {
	drawSelection,
	dropCursor,
	EditorView,
	highlightActiveLineGutter,
	keymap,
	lineNumbers,
	placeholder,
	type ViewUpdate,
} from '@codemirror/view';
import { imagesIn, pastedImages, pastedTable } from '../clipboard.ts';
import { keys } from '../shortcuts.ts';
import type { Command, SurfaceHost } from '../types.ts';
import { blockDecorations } from './blocks.ts';
import {
	insertFootnote,
	insertLink,
	insertTable,
	linkForPaste,
	moveCell,
	setHeading,
	templateCommand,
	toggleInline,
	toggleLines,
	wrapSelectionFilter,
} from './commands.ts';
import { issueGutter } from './issues.ts';
import { paperMarkdown } from './language.ts';
import { enterMarkup, indentListItem, outdentListItem, renumberFilter } from './lists.ts';
import { slashMenu } from './slash-trigger.ts';
import { paperHighlight, paperTheme, phrasesZh } from './theme.ts';
import { pendingField, startUploads } from './upload.ts';

export const formatCommands: Record<Command | 'mark' | 'footnote', (view: EditorView) => boolean> =
	{
		paragraph: setHeading(0),
		h2: setHeading(2),
		h3: setHeading(3),
		h4: setHeading(4),
		bold: toggleInline('**'),
		italic: toggleInline('*'),
		strike: toggleInline('~~'),
		code: toggleInline('`'),
		mark: toggleInline('=='),
		link: insertLink,
		ul: toggleLines('ul'),
		ol: toggleLines('ol'),
		task: toggleLines('task'),
		quote: toggleLines('quote'),
		codeBlock: templateCommand('```⟨ts⟩\n\n```', true),
		table: templateCommand('| ⟨表头⟩ | 表头 |\n| --- | --- |\n|  |  |', true),
		callout: templateCommand('> [!NOTE]\n> ⟨内容⟩', true),
		math: templateCommand('$$\n⟨E = mc^2⟩\n$$', true),
		rule: templateCommand('---\n', true),
		footnote: insertFootnote,
		undo,
		redo,
	};

export function createExtensions(
	host: SurfaceHost,
	changed: (update: ViewUpdate) => void,
): Extension[] {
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
			{ key: keys.preview, run: run(host.preview), preventDefault: true },
			{ key: keys.replace, run: openSearchPanel, preventDefault: true },
		]),
	);

	const dom = EditorView.domEventHandlers({
		paste(event, view) {
			const data = event.clipboardData;
			const files = pastedImages(data);
			if (files.length) {
				event.preventDefault();
				const { from, to } = view.state.selection.main;
				if (to > from) view.dispatch({ changes: { from, to }, userEvent: 'delete' });
				startUploads(view, files, from, host);
				return true;
			}
			const { main, ranges } = view.state.selection;
			if (ranges.length > 1) return false;
			const table = pastedTable(data);
			const placed = table && insertTable(view.state, table);
			if (placed) {
				event.preventDefault();
				view.dispatch(placed);
				return true;
			}
			const text = data?.getData('text/plain') ?? '';
			const link = linkForPaste(view.state.sliceDoc(main.from, main.to), text);
			if (!link) return false;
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
			const files = imagesIn(event.dataTransfer);
			if (!files.length) return false;
			event.preventDefault();
			const pos =
				view.posAtCoords({ x: event.clientX, y: event.clientY }) ?? view.state.selection.main.head;
			startUploads(view, files, pos, host);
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
		lineNumbers(),
		highlightActiveLineGutter(),
		issueGutter,
		paperMarkdown(),
		paperHighlight,
		paperTheme,
		blockDecorations,
		pendingField,
		slashMenu(host),
		search({ top: true }),
		placeholder(host.placeholder),
		EditorState.transactionFilter.of(renumberFilter),
		EditorState.transactionFilter.of(wrapSelectionFilter),
		markdownKeys,
		keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap]),
		dom,
		EditorView.contentAttributes.of({ lang: 'zh-CN', spellcheck: 'false', ...host.attributes }),
		EditorView.updateListener.of(changed),
	];
}

/** 列表里的 Tab 即使缩不进去也吃掉，免得焦点跳出编辑区；列表外不拦，保留用 Tab 离开编辑区的能力。 */
function inListOnly(state: EditorState) {
	const line = state.doc.lineAt(state.selection.main.head);
	return /^\s*(?:>\s?)*\s*(?:[-*+]|\d{1,9}[.)])(?:\s|$)/.test(line.text);
}
