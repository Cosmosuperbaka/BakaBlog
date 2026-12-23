/**
 * 粘贴或拖入图片：上传期间在正文里放一个占位（只是装饰，不写进正文，也不进撤销历史），
 * 传完换成图片写法，失败就撤掉占位并告诉页面原因。可以同时传多张，落下的顺序与放入时一致。
 */
import { StateEffect, StateField } from '@codemirror/state';
import { Decoration, EditorView, WidgetType } from '@codemirror/view';
import type { SurfaceHost } from '../types.ts';
import { imageMarkdown, mapPending, type Pending, placeBlock } from '../uploads.ts';

const addPending = StateEffect.define<readonly Pending[]>();
const finishPending = StateEffect.define<number>();

class UploadWidget extends WidgetType {
	readonly name: string;
	constructor(name: string) {
		super();
		this.name = name;
	}
	override eq(other: UploadWidget) {
		return other.name === this.name;
	}
	override toDOM() {
		const el = document.createElement('div');
		el.className = 'cm-upload';
		el.setAttribute('role', 'status');
		el.textContent = `正在上传 ${this.name}`;
		return el;
	}
}

export const pendingField = StateField.define<readonly Pending[]>({
	create: () => [],
	update(list, tr) {
		let finishing: number | null = null;
		let added: readonly Pending[] = [];
		for (const e of tr.effects) {
			if (e.is(finishPending)) finishing = e.value;
			if (e.is(addPending)) added = e.value;
		}
		const next =
			tr.docChanged || finishing !== null ? mapPending(list, tr.changes, finishing) : list;
		return added.length ? [...next, ...added] : next;
	},
	// 占位画成独立的一行：插入点在行首就画在这一行上面，否则画在下面，和图片最终落下的位置一致，
	// 不会把一段话从中间撑开。
	provide: (field) =>
		EditorView.decorations.compute([field, 'doc'], (state) =>
			Decoration.set(
				state.field(field).map((p) => {
					const line = state.doc.lineAt(p.pos);
					const above = p.pos === line.from;
					return Decoration.widget({
						widget: new UploadWidget(p.name),
						block: true,
						side: above ? -1 : 1,
					}).range(above ? line.from : line.to);
				}),
				true,
			),
		),
});

let seq = 0;

export function startUploads(
	view: EditorView,
	files: readonly File[],
	pos: number,
	host: Pick<SurfaceHost, 'upload' | 'notify'>,
) {
	// 光标在一行中间时落到行尾，不把一句话拆开；占位也画在这一行下面。
	const line = view.state.doc.lineAt(pos);
	const at = pos === line.from ? pos : line.to;
	const items = files.map((file) => ({ id: ++seq, pos: at, name: file.name || '图片', file }));
	view.dispatch({ effects: addPending.of(items.map(({ file: _, ...p }) => p)) });
	for (const item of items) {
		host.upload(item.file).then(
			(result) => {
				const current = view.state.field(pendingField, false)?.find((p) => p.id === item.id);
				if (!current) return;
				const insert = placeBlock(
					view.state.doc.toString(),
					current.pos,
					imageMarkdown(result, item.name),
				);
				view.dispatch({
					changes: { from: current.pos, insert },
					effects: finishPending.of(item.id),
					userEvent: 'input.upload',
				});
			},
			(error: unknown) => {
				if (!view.state.field(pendingField, false)?.some((p) => p.id === item.id)) return;
				view.dispatch({ effects: finishPending.of(item.id) });
				const reason = error instanceof Error ? error.message : String(error);
				host.notify(`${item.name} 没有传上去：${reason}`);
			},
		);
	}
}
