// @vitest-environment happy-dom

import type { CommentListItem } from '@bakablog/contract';
import { flushSync, mount, tick, unmount } from 'svelte';
import { afterEach, expect, it, vi } from 'vitest';
import { api } from '../lib/app.ts';
import Comments from '../pages/Comments.svelte';
import { motionStage, resetStage, setTokens } from './motion-stage.ts';

vi.mock('../lib/app.ts', async () => ({
	api: (await import('../lib/api.ts')).createClient(),
	admin: { summary: { stats: null, task: { busy: false }, load: async () => {} } },
}));

let app: ReturnType<typeof mount>;
afterEach(async () => {
	await unmount(app);
	resetStage();
});

const comment = (id: string): CommentListItem => ({
	id,
	postId: null,
	postTitle: null,
	postStatus: null,
	parentId: null,
	parentNickname: null,
	floor: 1,
	body: '留言',
	status: 'pending',
	canSpamSource: false,
	nickname: id,
	isOwner: false,
	createdAt: '2026-01-01T00:00:00Z',
	website: null,
});

it('通过一条后焦点落到补上来的那条，正在淡出的旧条目不算在内', async () => {
	const { frame } = motionStage();
	setTokens({ '--t-2': '260ms', '--t-3': '420ms' });
	let items = ['甲', '乙', '丙'].map(comment);
	api.commentList = vi.fn(async () => ({ items, total: items.length, posts: [] }));
	api.commentStatus = vi.fn(async (id) => {
		items = items.filter((item) => item.id !== id);
	});
	app = mount(Comments, { target: document.body });
	const row = (id: string) => document.querySelector<HTMLElement>(`[data-comment="${id}"]`);
	const press = (key: string) => {
		document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
		flushSync();
	};
	await vi.waitFor(() => expect(row('丙')).not.toBeNull());
	await tick();
	frame();
	row('甲')?.focus();
	press('a');
	await vi.waitFor(() => expect(document.activeElement).toBe(row('乙')));
	expect(api.commentStatus).toHaveBeenCalledExactlyOnceWith('甲', { status: 'approved' });
	expect(row('甲')?.inert).toBe(true);
	press('j');
	expect(document.activeElement).toBe(row('丙'));
	press('k');
	press('k');
	expect(document.activeElement).toBe(row('乙'));
});
