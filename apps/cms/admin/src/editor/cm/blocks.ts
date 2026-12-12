/**
 * 块级写法的整行装饰：代码块、公式块、引用、表格、标题。高亮样式只能落在文字上，
 * 整块的底色和竖线要按行加。只处理可见范围，长文也不慢。
 */
import { syntaxTree } from '@codemirror/language';
import type { Range } from '@codemirror/state';
import {
	Decoration,
	type DecorationSet,
	type EditorView,
	ViewPlugin,
	type ViewUpdate,
} from '@codemirror/view';

const kinds: Record<string, string> = {
	FencedCode: 'code',
	CodeBlock: 'code',
	MathBlock: 'math',
	Blockquote: 'quote',
	Table: 'table',
	HorizontalRule: 'hr',
};

const blank = Decoration.line({ class: 'cm-md-blank' });
const lineDeco = new Map<string, Decoration>();
function line(cls: string) {
	let deco = lineDeco.get(cls);
	if (!deco) {
		deco = Decoration.line({ class: cls });
		lineDeco.set(cls, deco);
	}
	return deco;
}

function build(view: EditorView): DecorationSet {
	const out: Range<Decoration>[] = [];
	const { doc } = view.state;
	const tree = syntaxTree(view.state);
	for (const { from, to } of view.visibleRanges) {
		for (let pos = from; pos <= to; ) {
			const line = doc.lineAt(pos);
			if (line.length === 0) out.push(blank.range(line.from));
			pos = line.to + 1;
		}
		tree.iterate({
			from,
			to,
			enter(node) {
				if (/^ATXHeading[1-6]$/.test(node.name) || /^SetextHeading[12]$/.test(node.name)) {
					out.push(line('cm-md-h').range(doc.lineAt(node.from).from));
					return false;
				}
				const kind = kinds[node.name];
				if (!kind) return;
				const first = doc.lineAt(node.from).number;
				const last = doc.lineAt(
					Math.max(
						node.from,
						node.to -
							(node.to > node.from && doc.sliceString(node.to - 1, node.to) === '\n' ? 1 : 0),
					),
				).number;
				for (
					let n = Math.max(first, doc.lineAt(from).number);
					n <= Math.min(last, doc.lineAt(to).number);
					n++
				) {
					const classes = [`cm-md-${kind}`];
					if (kind === 'code' || kind === 'math') {
						if (n === first) classes.push(`cm-md-${kind}-first`);
						if (n === last) classes.push(`cm-md-${kind}-last`);
					}
					out.push(line(classes.join(' ')).range(doc.line(n).from));
				}
				// 引用里的列表、代码块各管各的，引用本身只要竖线。
				return kind === 'quote' ? undefined : false;
			},
		});
	}
	return Decoration.set(out, true);
}

export const blockDecorations = ViewPlugin.fromClass(
	class {
		decorations: DecorationSet;
		constructor(view: EditorView) {
			this.decorations = build(view);
		}
		update(update: ViewUpdate) {
			if (
				update.docChanged ||
				update.viewportChanged ||
				syntaxTree(update.startState) !== syntaxTree(update.state)
			)
				this.decorations = build(update.view);
		}
	},
	{ decorations: (v) => v.decorations },
);
