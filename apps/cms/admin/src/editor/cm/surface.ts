/** Markdown 源码模式的编辑面。 */
import { Compartment, EditorSelection, EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import type { Active, BlockStyle, Command, Surface, SurfaceHost } from '../types.ts';
import { imageMarkdown, placeBlock } from '../uploads.ts';
import { insertTemplate } from './commands.ts';
import { setIssues } from './issues.ts';
import { createExtensions, formatCommands } from './setup.ts';
import { closeSlash, slashField } from './slash-trigger.ts';
import { startUploads } from './upload.ts';

/** 源码里格式就写在字面上，只看这一行开头的标记，不去推断行内格式。 */
function active(line: string): Active {
	const heading = /^(#{2,4})\s/.exec(line);
	const on = new Set<Command>();
	if (/^\s*[-*+]\s\[[ xX]\]\s/.test(line)) on.add('task');
	else if (/^\s*[-*+]\s/.test(line)) on.add('ul');
	else if (/^\s*\d{1,9}[.)]\s/.test(line)) on.add('ol');
	else if (/^\s*>/.test(line)) on.add('quote');
	const block: BlockStyle = heading ? (`h${heading[1]?.length}` as BlockStyle) : 'paragraph';
	return { block, on };
}

export function sourceSurface(parent: HTMLElement, text: string, host: SurfaceHost): Surface {
	const report = () => {
		const line = view.state.doc.lineAt(view.state.selection.main.head);
		host.cursor(line.number, active(line.text));
	};
	/** 外面整篇替换时不再报回去。 */
	let replacing = false;
	const described = new Compartment();
	const view: EditorView = new EditorView({
		parent,
		state: EditorState.create({
			doc: text,
			extensions: [
				described.of([]),
				createExtensions(host, (update) => {
					if (update.docChanged && !replacing) host.change(update.state.doc.toString());
					if (update.docChanged || update.selectionSet) report();
				}),
			],
		}),
	});
	report();

	return {
		run(command) {
			formatCommands[command](view);
			view.focus();
		},
		insertImage(image) {
			const { from, to } = view.state.selection.main;
			const doc = view.state.doc.toString();
			const insert = placeBlock(doc.slice(0, from) + doc.slice(to), from, imageMarkdown(image, ''));
			view.dispatch({
				changes: { from, to, insert },
				selection: EditorSelection.cursor(from + insert.length),
				scrollIntoView: true,
				userEvent: 'input',
			});
			view.focus();
		},
		uploadImages: (files) => startUploads(view, files, view.state.selection.main.head, host),
		pickSlash(item) {
			const open = view.state.field(slashField);
			if (open) {
				const replace = { from: open.from, to: view.state.selection.main.head };
				if (item && item.id !== 'footnote')
					view.dispatch(
						insertTemplate(view.state, item.template, { block: !!item.block, replace }),
						{ effects: closeSlash.of(null) },
					);
				else {
					view.dispatch({ changes: replace, effects: closeSlash.of(null) });
					if (item) formatCommands.footnote(view);
				}
			}
			view.focus();
		},
		closeSlash() {
			if (view.state.field(slashField)) view.dispatch({ effects: closeSlash.of(null) });
		},
		describe(attributes) {
			const next = EditorView.contentAttributes.of(attributes);
			view.dispatch({ effects: described.reconfigure(next) });
		},
		reveal(line) {
			const target = view.state.doc.line(Math.max(1, Math.min(line, view.state.doc.lines)));
			view.dispatch({
				selection: EditorSelection.cursor(target.from),
				effects: EditorView.scrollIntoView(target.from, { y: 'start', yMargin: 96 }),
			});
			view.focus();
		},
		set(next) {
			replacing = true;
			view.dispatch({
				changes: { from: 0, to: view.state.doc.length, insert: next },
				selection: EditorSelection.cursor(Math.min(view.state.selection.main.head, next.length)),
			});
			replacing = false;
		},
		setIssues: (issues) => view.dispatch({ effects: setIssues.of(issues) }),
		focus: () => view.focus(),
		destroy: () => view.destroy(),
	};
}
