/**
 * 目录页的“上移 / 下移”：界面上调整先后，底层仍写每项的排序字段。
 * 把 index 处的一项与相邻项换位，只改动必须改的项：排序值互不相同时只改换位的两项，
 * 有重复（例如新建时都是 0）时按新的次序整体重排成 1、2、3……
 */
interface Ordered {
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

/** 按列表项的序号写回排序，冲突和列表刷新沿用编辑器的处理。 */
export function listReorder<Item extends Ordered>(
	list: { items: readonly Item[] },
	edit: {
		readonly id: string | null;
		mutate(operation: () => Promise<unknown>): Promise<boolean>;
	},
	write: (item: Item, sort: number) => Promise<unknown>,
) {
	function blocked(index: number, delta: -1 | 1) {
		const plan = reorderPlan(list.items, index, delta);
		if (!plan) return delta < 0 ? '已经在最前面' : '已经在最后面';
		const editing = edit.id;
		if (editing && plan.some(({ item }) => item.id === editing))
			return '正在编辑这一项，先保存或放弃再调整顺序';
		return undefined;
	}
	return {
		get nextSort() {
			return nextSort(list.items);
		},
		blocked,
		async move(index: number, delta: -1 | 1) {
			const plan = reorderPlan(list.items, index, delta);
			if (!plan || blocked(index, delta)) return false;
			return edit.mutate(async () => {
				for (const { item, sort } of plan) await write(item, sort);
			});
		},
	};
}
