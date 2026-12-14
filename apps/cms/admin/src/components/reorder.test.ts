import { expect, it } from 'vitest';
import { nextSort, reorderPlan } from './reorder.ts';

const row = (id: string, sort: number) => ({ id, sort });

it('排序值各不相同时只交换相邻两项的排序', () => {
	const items = [row('a', 1), row('b', 5), row('c', 9)];
	expect(reorderPlan(items, 1, -1)?.map(({ item, sort }) => [item.id, sort])).toEqual([
		['b', 1],
		['a', 5],
	]);
});

it('排序值重复时按新的次序整体重排', () => {
	const items = [row('a', 0), row('b', 0), row('c', 0)];
	expect(reorderPlan(items, 2, -1)?.map(({ item, sort }) => [item.id, sort])).toEqual([
		['a', 1],
		['c', 2],
		['b', 3],
	]);
});

it('已在两端时不能再移动', () => {
	const items = [row('a', 1), row('b', 2)];
	expect(reorderPlan(items, 0, -1)).toBeNull();
	expect(reorderPlan(items, 1, 1)).toBeNull();
});

it('新建的一项排在最后', () => {
	expect(nextSort([row('a', 3), row('b', 7)])).toBe(8);
	expect(nextSort([])).toBe(1);
});
