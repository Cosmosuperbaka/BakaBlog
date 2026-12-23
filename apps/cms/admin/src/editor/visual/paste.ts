/** 可视编辑面的粘贴、复制与拖放。 */
import { DOMParser, type Node, type ParseOptions, Slice } from 'prosemirror-model';
import { TextSelection } from 'prosemirror-state';
import type { EditorProps, EditorView } from 'prosemirror-view';
import { fromCodeEditor, imagesIn, lostImages, pastedImages, tidy } from '../clipboard.ts';
import { linkFromPaste } from '../link.ts';
import type { SurfaceHost } from '../types.ts';
import { insertBlocks } from './commands.ts';
import { readMarkdown, writeMarkdown } from './markdown.ts';
import { schema } from './schema.ts';

const { nodes, marks } = schema;

/** 粘进来的纯文字按 Markdown 理解。 */
function parsePasted(text: string) {
	const { doc } = readMarkdown(text.replace(/\r\n?/g, '\n'));
	const open = (node: Node | null) => (node?.type === nodes.paragraph ? 1 : 0);
	return new Slice(doc.content, open(doc.firstChild), open(doc.lastChild));
}

/** 编辑器里复制出来的 HTML 带着这个记号，照原样读；没有的是别处来的。 */
const own = 'data-pm-slice';

class OutsideParser extends DOMParser {
	override parseSlice(dom: ParentNode & globalThis.Node, options?: ParseOptions) {
		if (dom instanceof HTMLElement && !dom.querySelector(`[${own}]`)) tidy(dom);
		return super.parseSlice(dom, options);
	}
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

/** 整块放在光标所在的段落后面，光标停在这一块的末尾。 */
function pasteWhole(view: EditorView, block: Node) {
	const tr = view.state.tr.deleteSelection();
	const at = insertBlocks(tr, [block]);
	tr.setSelection(TextSelection.create(tr.doc, at + 1 + block.content.size));
	view.dispatch(tr.scrollIntoView());
}

function pasteCode(view: EditorView, { text, lang }: { text: string; lang: string }) {
	const { tr } = view.state;
	if (lang === 'markdown' || lang === 'plaintext')
		view.dispatch(tr.replaceSelection(parsePasted(text)).scrollIntoView());
	else if (text.includes('\n'))
		pasteWhole(view, nodes.code_block.create({ lang }, schema.text(text)));
	else view.dispatch(tr.insertText(text).scrollIntoView());
}

/** 几行的代码与表格整块放，不和光标两边的字接在一起。都不是时给 false，按平常的办法放。 */
function pasteBlocks(view: EditorView, { content, openStart, openEnd }: Slice) {
	const whole = (node: Node | null) => !!node?.type.spec.code && node.textContent.includes('\n');
	const { firstChild, lastChild } = content;
	if (!whole(firstChild) && !whole(lastChild)) return false;
	if (firstChild && firstChild === lastChild) pasteWhole(view, firstChild);
	else {
		const closed = new Slice(
			content,
			whole(firstChild) ? 0 : openStart,
			whole(lastChild) ? 0 : openEnd,
		);
		view.dispatch(view.state.tr.replaceSelection(closed).scrollIntoView());
	}
	return true;
}

/** 选中几个字再粘贴网址，就给它们加上链接。 */
function pasteLink(view: EditorView, text: string) {
	const { from, to, $from, $to } = view.state.selection;
	if (!$from.sameParent($to) || !$from.parent.type.allowsMarkType(marks.link)) return false;
	const href = linkFromPaste(view.state.doc.textBetween(from, to, '\n'), text);
	if (href) view.dispatch(view.state.tr.addMark(from, to, marks.link.create({ href })));
	return !!href;
}

export const clipboardProps = (
	host: SurfaceHost,
	upload: (files: readonly File[], at: number) => void,
): EditorProps => ({
	clipboardParser: new OutsideParser(schema, DOMParser.fromSchema(schema).rules),
	// 按住 Shift 粘贴时照字面放。
	clipboardTextParser: (text, _context, plain) => (plain ? null : parsePasted(text)) as Slice,
	clipboardTextSerializer: copyText,
	handlePaste(view, { clipboardData: data }, slice) {
		const files = pastedImages(data);
		const { $from, from } = view.state.selection;
		if (files.length) {
			upload(files, from);
			return true;
		}
		if ($from.parent.type.spec.code) return false;
		const copied = fromCodeEditor(data);
		if (copied) {
			pasteCode(view, copied);
			return true;
		}
		if (data?.getData('text/html').includes(own)) return false;
		const lost = lostImages(data);
		if (lost)
			host.notify(
				`有 ${lost} 张图没有跟着粘进来，它们只在原来的软件里。请把图片单独复制一次，或从媒体库里选。`,
			);
		return pasteBlocks(view, slice) || pasteLink(view, data?.getData('text/plain') ?? '');
	},
	handleDrop(view, event) {
		// 在正文里拖动图片时，浏览器也会带上它的文件。
		if (!event.dataTransfer?.files.length || view.dragging) return false;
		const files = imagesIn(event.dataTransfer);
		const spot = view.posAtCoords({ left: event.clientX, top: event.clientY });
		if (files.length) upload(files, spot?.pos ?? view.state.selection.from);
		else host.notify('正文里只能放图片。');
		return true;
	},
});
