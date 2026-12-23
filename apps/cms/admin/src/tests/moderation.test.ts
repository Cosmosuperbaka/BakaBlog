import { type CommentListItem, searchMaxLength } from '@bakablog/contract';
import { render } from 'svelte/server';
import { expect, it, vi } from 'vitest';
import CommentItem from '../components/comments/CommentItem.svelte';
import { editPath } from '../lib/admin.svelte.ts';
import { createClient } from '../lib/api.ts';
import { comments } from '../lib/comments.svelte.ts';
import { overview } from '../lib/operations.svelte.ts';
import Activity from '../pages/Activity.svelte';

vi.mock('../lib/app.ts', async () => ({
	api: (await import('../lib/api.ts')).createClient(),
	admin: { query: () => new URLSearchParams() },
}));

function row(fields: Partial<CommentListItem>, busy = false) {
	const api = createClient();
	const model = comments(api, overview(api));
	model.list.busy = busy;
	const item: CommentListItem = {
		id: 'one',
		postId: 'post',
		postTitle: '日记',
		postStatus: 'published',
		parentId: null,
		parentNickname: null,
		floor: 1,
		body: '留言',
		status: 'approved',
		canSpamSource: false,
		nickname: '访客',
		isOwner: false,
		createdAt: '2026-01-01T00:00:00Z',
		website: null,
		...fields,
	};
	return render(CommentItem, {
		props: {
			item,
			model,
			current: true,
			showStatus: true,
			remove: vi.fn(),
			spamSource: vi.fn(),
			moderate: vi.fn(),
		},
	}).body.replace(/<!--[\s\S]*?-->/g, '');
}

it('列表加载期间留言行的原生复选框禁用', () => {
	expect(row({}, true)).toMatch(/<input[^>]*disabled/);
	expect(row({})).not.toMatch(/<input[^>]*disabled/);
});

it('隐藏楼层不提供回复按钮，回收站保留文章名称并移除编辑地址', () => {
	const link = `href="${editPath('post')}"`;
	expect(row({})).toContain(link);
	expect(row({})).toContain('>回复<');
	expect(row({ floor: null })).not.toContain('>回复<');
	const trashed = row({ postStatus: 'trashed', floor: null });
	expect(trashed).toContain('《日记》');
	expect(trashed).not.toContain(link);
	expect(trashed).not.toContain('>回复<');
});

it('同为待审，只有尚能按来源处理的记录提供同来源操作', () => {
	const status = 'pending';
	expect(row({ status, canSpamSource: true })).toContain('同来源全部拒绝');
	expect(row({ status, canSpamSource: false })).not.toContain('同来源全部拒绝');
});

it('操作记录的原生搜索框使用契约长度上限', () => {
	const html = render(Activity).body;
	const search = html.match(/<input[^>]*name="q"[^>]*>/)?.[0];
	expect(search).toContain(`maxlength="${searchMaxLength}"`);
});
