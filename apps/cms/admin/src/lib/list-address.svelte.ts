import type { z } from 'zod';
import type { createAdmin } from './admin.svelte.ts';
import type { Filters, PagedList, Paging } from './state.svelte.ts';

/**
 * 列表的筛选、搜索与页码跟地址互通：刷新、返回、收藏都还是那一页。
 * start 列出这一页能筛的项目与各自的初始值；还是初始值的不写进地址，初始有值而选了「全部」的写成 all。
 * 地址里的值按契约校验，认不得的当没写。在组件初始化时调用，得到该从第几页读起。
 */
export function listAddress<Item, Query extends Paging>(
	admin: Pick<ReturnType<typeof createAdmin>, 'query' | 'annotate'>,
	list: PagedList<Item, Query>,
	schema: z.ZodObject,
	start: Filters<Query>,
) {
	const names = Object.keys(start) as (keyof Filters<Query> & string)[];
	const query = admin.query();
	for (const name of names) {
		const text = query.get(name);
		const parsed = schema.shape[name]?.safeParse(text);
		if (text !== null && parsed?.success)
			list.filters[name] = parsed.data as Filters<Query>[typeof name];
		else if (text !== 'all') list.filters[name] = start[name];
	}
	$effect(() => {
		// 读成了才写，地址说的总是眼前这一份。
		if (!list.applied || list.busy || list.error) return;
		const next = new URLSearchParams();
		for (const name of names) {
			const value = list.applied[name];
			if (value !== start[name]) next.set(name, value === undefined ? 'all' : String(value));
		}
		if (list.page > 1) next.set('page', String(list.page));
		admin.annotate(next);
	});
	const page = Number(query.get('page'));
	return Number.isSafeInteger(page) && page > 0 ? page : 1;
}
