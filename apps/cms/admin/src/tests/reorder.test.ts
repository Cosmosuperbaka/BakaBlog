import { expect, it, vi } from 'vitest';
import { ApiError, createClient } from '../lib/api.ts';
import { friends, pages, projects } from '../lib/catalog.svelte.ts';
import { nextSort, reorderPlan } from '../lib/reorder.svelte.ts';
import { time } from './post.ts';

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

it('作品只交换相邻两项，携带各自的列表序号，写完刷新一次', async () => {
	const api = createClient();
	api.projectList = vi.fn().mockResolvedValue({ items: [] });
	api.projectUpdate = vi.fn();
	const { list, edit, order } = projects(api);
	const fields = { ...edit.form, name: '作品', tags: ['博客'] };
	list.items = [
		{ ...fields, id: 'a', version: 7, sort: 2 },
		{ ...fields, id: 'b', version: 4, sort: 6 },
		{ ...fields, id: 'c', version: 2, sort: 9 },
	];
	expect(order.nextSort).toBe(10);
	const pending = order.move(1, -1);
	expect(await order.move(1, -1)).toBe(false);
	expect(await pending).toBe(true);
	expect(vi.mocked(api.projectUpdate).mock.calls).toEqual([
		['b', { ...fields, sort: 2, expectedVersion: 4 }],
		['a', { ...fields, sort: 6, expectedVersion: 7 }],
	]);
	expect(api.projectList).toHaveBeenCalledTimes(1);
	expect(order.nextSort).toBe(1);
});

it('友链排序重复时保护重排涉及的编辑项，退出编辑后按新次序逐条写入', async () => {
	const api = createClient();
	api.friendList = vi.fn().mockResolvedValue({ items: [] });
	api.friendUpdate = vi.fn();
	const { list, edit, order } = friends(api);
	const fields = { ...edit.form, name: '友链', url: 'https://example.com/' };
	const first = { ...fields, id: 'a', version: 5 };
	list.items = [first, { ...fields, id: 'b', version: 3 }, { ...fields, id: 'c', version: 8 }];
	await edit.edit(first);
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

it('页面排序只发可写字段，遇到版本冲突就停下并保留表单，确认后重读列表', async () => {
	const api = createClient();
	api.pageList = vi.fn().mockResolvedValue({ items: [] });
	const conflict = new ApiError(409, 'conflict', '版本已过期', {}, 8);
	api.pageUpdate = vi.fn().mockRejectedValue(conflict);
	const { list, edit, order } = pages(api);
	const fields = { title: '关于', slug: 'about', body: '正文', showInNav: true };
	const dates = { createdAt: time, updatedAt: time };
	list.items = [
		{ ...fields, ...dates, id: 'a', version: 7, sort: 1 },
		{ ...fields, ...dates, id: 'b', slug: 'now', version: 3, sort: 5 },
	];
	edit.form.title = '未提交';
	expect(await order.move(0, 1)).toBe(false);
	expect(api.pageUpdate).toHaveBeenCalledExactlyOnceWith('a', {
		...fields,
		sort: 5,
		expectedVersion: 7,
	});
	expect(edit.action.error).toBe(conflict);
	expect(edit.versionConflict?.title('页面')).toBe('这个页面在别处被改过');
	expect(edit.versionConflict?.version).toBe(8);
	expect(api.pageList).not.toHaveBeenCalled();
	expect(await edit.versionConflict?.reload()).toBe(true);
	expect(api.pageList).toHaveBeenCalledTimes(1);
	expect(edit.versionConflict).toBeNull();
	expect(edit.form.title).toBe('未提交');
});
