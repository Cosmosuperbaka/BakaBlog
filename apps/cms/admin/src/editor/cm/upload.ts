/**
 * 粘贴或拖入图片：上传期间在正文里放一个占位（只是装饰，不写进正文，也不进撤销历史），
 * 传完换成图片写法，失败就撤掉占位并告诉页面原因。可以同时传多张，落下的顺序与放入时一致。
 */
import { type ChangeDesc, StateEffect, StateField } from '@codemirror/state';
import { Decoration, EditorView, WidgetType } from '@codemirror/view';

export interface Pending {
	id: number;
	pos: number;
	name: string;
}

export type UploadResult = { path: string; alt?: string };

const addPending = StateEffect.define<readonly Pending[]>();
const finishPending = StateEffect.define<number>();

/**
 * 占位跟着改动移动。完成第 id 张时它的图片写法插在占位处：排在它前面的占位留在插入点之前，
 * 排在后面的挪到之后，所以先传完的图不会插到前一张的前面。
 */
export function mapPending(
	list: readonly Pending[],
	changes: ChangeDesc,
	finishing: number | null,
): Pending[] {
	return list
		.filter((p) => p.id !== finishing)
		.map((p) => ({
			...p,
			pos: changes.mapPos(p.pos, finishing !== null && p.id < finishing ? -1 : 1),
		}));
}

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

/** 图片写法；替代文字里的方括号要转义，不然会提前结束。 */
export function imageMarkdown(result: UploadResult, fileName: string): string {
	const alt = (result.alt ?? fileName.replace(/\.[^.]+$/, '')).replace(/[[\]\\]/g, (c) => `\\${c}`);
	// encodeURIComponent 不编码圆括号，这里手动转成百分号形式。
	const path = result.path.replace(
		/[()\s]/g,
		(c) => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`,
	);
	return `![${alt}](${path})`;
}

/**
 * 插在 pos 处时前后要补的换行：图片自成一段，前后各空一行，免得和相邻的段落连成一段
 * （连成一段时图片会跟着首行缩进挤出版心）。文首、文末不补。
 */
export function placeImage(doc: string, pos: number, markdown: string): string {
	const before = doc.slice(Math.max(0, pos - 2), pos);
	const after = doc.slice(pos, pos + 2);
	const lead =
		pos === 0 || before === '\n\n' || (pos === 1 && before === '\n')
			? ''
			: before.endsWith('\n')
				? '\n'
				: '\n\n';
	const trail =
		pos === doc.length || after === '\n\n' || (after === '\n' && pos + 1 === doc.length)
			? ''
			: after.startsWith('\n')
				? '\n'
				: '\n\n';
	return lead + markdown + trail;
}

let seq = 0;

export function startUploads(
	view: EditorView,
	files: readonly File[],
	pos: number,
	upload: (file: File) => Promise<UploadResult>,
	onError: (name: string, reason: string) => void,
) {
	// 光标在一行中间时落到行尾，不把一句话拆开；占位也画在这一行下面。
	const line = view.state.doc.lineAt(pos);
	const at = pos === line.from ? pos : line.to;
	const items = files.map((file) => ({ id: ++seq, pos: at, name: file.name || '图片', file }));
	view.dispatch({ effects: addPending.of(items.map(({ file: _, ...p }) => p)) });
	for (const item of items) {
		upload(item.file).then(
			(result) => {
				const current = view.state.field(pendingField, false)?.find((p) => p.id === item.id);
				if (!current) return;
				const insert = placeImage(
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
				onError(item.name, error instanceof Error ? error.message : String(error));
			},
		);
	}
}

/** 正文里还有没传完的图片。 */
export function hasPending(view: EditorView) {
	return (view.state.field(pendingField, false)?.length ?? 0) > 0;
}
