/**
 * 目录页的“上移 / 下移”：界面上调整先后，底层仍写每项的排序字段。
 * 把 index 处的一项与相邻项换位，只改动必须改的项：排序值互不相同时只改换位的两项，
 * 有重复（例如新建时都是 0）时按新的次序整体重排成 1、2、3……
 */
export interface Ordered {
	id: string;
	sort: number;
}

export function reorderPlan<Item extends Ordered>(
	items: readonly Item[],
	index: number,
	delta: -1 | 1,
): { item: Item; sort: number }[] | null {
	const target = index + delta;
	if (index < 0 || index >= items.length || target < 0 || target >= items.length) return null;
	const next = [...items];
	const [moved] = next.splice(index, 1);
	if (!moved) return null;
	next.splice(target, 0, moved);
	const ascending = items.every(({ sort }, i) => i === 0 || (items[i - 1]?.sort ?? 0) < sort);
	if (ascending) {
		const a = items[index] as Item;
		const b = items[target] as Item;
		return [
			{ item: a, sort: b.sort },
			{ item: b, sort: a.sort },
		];
	}
	return next
		.map((item, position) => ({ item, sort: position + 1 }))
		.filter(({ item, sort }) => item.sort !== sort);
}

/** 新建的一项排在最后。 */
export function nextSort(items: readonly Ordered[]) {
	return items.reduce((top, { sort }) => Math.max(top, sort), 0) + 1;
}

/**
 * 给目录页接上上移、下移：write 用打开列表时读到的序号写回单项的排序，
 * run 一般是编辑器的 mutate，这样版本冲突与列表刷新沿用同一套处理。
 */
export function listReorder<Item extends Ordered>(options: {
	items: () => readonly Item[];
	/** 表单里正在编辑的那一项；它的序号一变，保存就会冲突，所以不许同时调整它。 */
	editing: () => string | null;
	write: (item: Item, sort: number) => Promise<unknown>;
	run: (operation: () => Promise<unknown>) => Promise<boolean>;
}) {
	function blocked(index: number, delta: -1 | 1) {
		const plan = reorderPlan(options.items(), index, delta);
		if (!plan) return delta < 0 ? '已经在最前面' : '已经在最后面';
		const editing = options.editing();
		if (editing && plan.some(({ item }) => item.id === editing))
			return '正在编辑这一项，先保存或放弃再调整顺序';
		return undefined;
	}
	return {
		blocked,
		async move(index: number, delta: -1 | 1) {
			const plan = reorderPlan(options.items(), index, delta);
			if (!plan || blocked(index, delta)) return false;
			return options.run(async () => {
				for (const { item, sort } of plan) await options.write(item, sort);
			});
		},
	};
}
