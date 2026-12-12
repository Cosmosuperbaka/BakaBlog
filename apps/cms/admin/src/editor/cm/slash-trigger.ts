/**
 * 斜杠菜单的触发与键盘：在空行行首输入 `/`（中文标点状态下是 `、`）打开，
 * 之后输入的字作为筛选词；离开这一行、打出空白、删掉斜杠、按 Esc 都会关上。
 * 菜单本身由组件画，这里只维护状态并把方向键、回车交给组件。
 */
import { Prec, StateEffect, StateField, type Transaction } from '@codemirror/state';
import { type EditorView, keymap, ViewPlugin, type ViewUpdate } from '@codemirror/view';

export interface SlashState {
	/** 斜杠所在的位置。 */
	from: number;
	query: string;
}

const TRIGGERS = new Set(['/', '、']);
export const closeSlash = StateEffect.define<null>();

function opened(tr: Transaction): SlashState | null {
	const sel = tr.state.selection.main;
	if (!tr.docChanged || !sel.empty || !tr.isUserEvent('input.type')) return null;
	let found: SlashState | null = null;
	tr.changes.iterChanges((_fa, _ta, fromB, toB, inserted) => {
		const text = inserted.toString();
		if (!TRIGGERS.has(text) || toB !== sel.head) return;
		const line = tr.state.doc.lineAt(fromB);
		if (tr.state.sliceDoc(line.from, fromB).trim() === '') found = { from: fromB, query: '' };
	});
	return found;
}

export function nextSlash(value: SlashState | null, tr: Transaction): SlashState | null {
	if (tr.effects.some((e) => e.is(closeSlash))) return null;
	if (!value) return opened(tr);
	const from = tr.changes.mapPos(value.from, 1);
	const { doc } = tr.state;
	const sel = tr.state.selection.main;
	if (!TRIGGERS.has(doc.sliceString(from, from + 1))) return null;
	if (!sel.empty || sel.head <= from || doc.lineAt(sel.head).number !== doc.lineAt(from).number)
		return null;
	// 输入法组字时拼音之间可能夹着分隔用的撇号。
	const query = doc.sliceString(from + 1, sel.head).replace(/'/g, '');
	if (/\s/.test(query) || query.length > 24) return null;
	return { from, query };
}

export const slashField = StateField.define<SlashState | null>({
	create: () => null,
	update: nextSlash,
});

export interface SlashHost {
	/** 状态变化时调用；coords 是斜杠左下角相对视口的位置。 */
	change(
		state: SlashState | null,
		coords: { left: number; top: number; bottom: number } | null,
	): void;
	move(delta: number): void;
	accept(): void;
}

export function slashMenu(host: SlashHost) {
	const plugin = ViewPlugin.fromClass(
		class {
			update(update: ViewUpdate) {
				const before = update.startState.field(slashField);
				const after = update.state.field(slashField);
				if (before === after && !update.geometryChanged) return;
				if (!after) {
					host.change(null, null);
					return;
				}
				update.view.requestMeasure({
					read: (view) => view.coordsAtPos(after.from, 1),
					write: (coords) => host.change(after, coords),
				});
			}
		},
	);
	const active = (view: EditorView) => view.state.field(slashField) !== null;
	/** 菜单开着时执行 act 并吞掉按键，关着时让按键照常生效。 */
	const when = (act: () => void) => (view: EditorView) => {
		if (!active(view)) return false;
		act();
		return true;
	};
	const keys = Prec.highest(
		keymap.of([
			{
				key: 'ArrowDown',
				run: when(() => host.move(1)),
			},
			{
				key: 'ArrowUp',
				run: when(() => host.move(-1)),
			},
			{
				key: 'Enter',
				run: when(() => host.accept()),
			},
			{
				key: 'Tab',
				run: when(() => host.accept()),
			},
			{
				key: 'Escape',
				run: (view) => {
					if (!active(view)) return false;
					view.dispatch({ effects: closeSlash.of(null) });
					return true;
				},
			},
		]),
	);
	return [slashField, plugin, keys];
}
