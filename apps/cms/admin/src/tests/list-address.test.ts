// @vitest-environment svelte-client

import {
	commentListQuerySchema,
	limits,
	mediaListQuerySchema,
	postListQuerySchema,
} from '@bakablog/contract';
import { flushSync } from 'svelte';
import { expect, it, vi } from 'vitest';
import { PagedList } from '../lib/state.svelte.ts';
import { watchAddress } from './watch.svelte.ts';

function address(search: string) {
	const written: string[] = [];
	return {
		written,
		admin: {
			query: () => new URLSearchParams(search),
			annotate: (query: URLSearchParams) => void written.push(String(query)),
		},
	};
}

it('从地址里读出筛选与页码，认不得的当没写', () => {
	const read = (search: string) => {
		const list = new PagedList(vi.fn());
		const { page, stop } = watchAddress(address(search).admin, list, postListQuerySchema, {
			status: undefined,
			q: undefined,
		});
		stop();
		return { page, ...list.filters };
	};
	expect(read('status=draft&q=%E6%B5%B7&page=3')).toEqual({ status: 'draft', q: '海', page: 3 });
	expect(read('status=wrong&page=-1&tag=博客')).toEqual({ page: 1 });
	expect(read(`q=${'海'.repeat(limits.search + 1)}&page=1.5`)).toEqual({ page: 1 });
});

it('有初始值的筛选：没写就是初始值，写 all 是不筛，本来就有 all 的照字面算', () => {
	const read = (
		search: string,
		schema: typeof mediaListQuerySchema | typeof commentListQuerySchema,
		start: object,
	) => {
		const list = new PagedList(vi.fn());
		watchAddress(address(search).admin, list, schema, start).stop();
		return { ...list.filters };
	};
	const comments = { status: 'pending' };
	expect(read('', commentListQuerySchema, comments)).toEqual({ status: 'pending' });
	expect(read('status=all', commentListQuerySchema, comments)).toEqual({});
	expect(read('status=nope', commentListQuerySchema, comments)).toEqual({ status: 'pending' });
	const media = { usage: 'all' };
	expect(read('', mediaListQuerySchema, media)).toEqual({ usage: 'all' });
	expect(read('usage=all', mediaListQuerySchema, media)).toEqual({ usage: 'all' });
	expect(read('usage=unused', mediaListQuerySchema, media)).toEqual({ usage: 'unused' });
});

it('读成了才写进地址：初始值与第一页不写，读不到时地址不动', async () => {
	const read = vi.fn(async () => ({ items: [1], total: 90 }));
	const list = new PagedList(read);
	const { admin, written } = address('page=2');
	const { page, stop } = watchAddress(admin, list, commentListQuerySchema, {
		status: 'pending',
		postId: undefined,
	});
	flushSync();
	expect(written).toEqual([]);
	const first = list.open(page);
	flushSync();
	expect(written).toEqual([]);
	await first;
	flushSync();
	expect(written).toEqual(['page=2']);
	Object.assign(list.filters, { status: undefined, postId: 'one' });
	await list.apply();
	flushSync();
	expect(written.at(-1)).toBe('status=all&postId=one');
	Object.assign(list.filters, { status: 'pending', postId: '' });
	await list.apply();
	flushSync();
	expect(written.at(-1)).toBe('');

	const before = written.length;
	read.mockRejectedValueOnce(new Error());
	await list.go(3);
	flushSync();
	expect(written).toHaveLength(before);
	await list.retry();
	flushSync();
	expect(list.page).toBe(3);
	expect(written.at(-1)).toBe('page=3');
	stop();
});
