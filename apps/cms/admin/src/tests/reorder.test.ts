import { expect, it, vi } from 'vitest';
import { createClient } from '../lib/api.ts';
import { friends } from '../lib/friends.svelte.ts';
import { overview } from '../lib/operations.svelte.ts';
import { nextSort, reorderPlan } from '../lib/reorder.svelte.ts';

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

it('友链排序重复时保护重排涉及的编辑项，退出编辑后按新次序逐条写入', async () => {
	const api = createClient();
	api.friendList = vi.fn().mockResolvedValue({ items: [] });
	api.friendUpdate = vi.fn();
	api.stats = vi.fn();
	const { list, edit, order } = friends(api, overview(api));
	const fields = { ...edit.form, name: '友链', url: 'https://example.com/' };
	const first = { ...fields, id: 'a', version: 5 };
	list.items = [first, { ...fields, id: 'b', version: 3 }, { ...fields, id: 'c', version: 8 }];
	edit.edit(first);
	expect(order.blocked(1, 1)).toBe('正在编辑这一项，先保存或放弃再调整顺序');
	expect(await order.move(1, 1)).toBe(false);
	expect(api.friendUpdate).not.toHaveBeenCalled();
	edit.reset();
	expect(await order.move(1, 1)).toBe(true);
	expect(vi.mocked(api.friendUpdate).mock.calls).toEqual([
		['a', { ...fields, sort: 1, expectedVersion: 5 }],
		['c', { ...fields, sort: 2, expectedVersion: 8 }],
		['b', { ...fields, sort: 3, expectedVersion: 3 }],
	]);
});
