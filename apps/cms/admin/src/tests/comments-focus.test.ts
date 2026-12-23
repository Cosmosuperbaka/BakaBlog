// @vitest-environment happy-dom

import type { CommentListItem } from '@bakablog/contract';
import { flushSync, mount, tick, unmount } from 'svelte';
import { afterEach, expect, it, vi } from 'vitest';
import { api } from '../lib/app.ts';
import { hasUnsaved } from '../lib/leave-guard.svelte.ts';
import Comments from '../pages/Comments.svelte';
import { motionStage, resetStage, setTokens } from './motion-stage.ts';

vi.mock('../lib/app.ts', async () => ({
	api: (await import('../lib/api.ts')).createClient(),
	admin: {
		summary: { stats: null, task: { busy: false }, load: async () => {} },
		query: () => new URLSearchParams(),
		annotate() {},
	},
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

it('回复框收起、发出之后焦点回到那条留言，没发出去的离页前先确认', async () => {
	motionStage();
	const items = [{ ...comment('甲'), status: 'approved' as const }, comment('乙')];
	api.commentList = vi.fn(async () => ({ items, total: items.length, posts: [] }));
	api.commentReply = vi.fn();
	app = mount(Comments, { target: document.body });
	const row = () => document.querySelector<HTMLElement>('[data-comment="甲"]');
	const box = () => row()?.querySelector<HTMLTextAreaElement>('.reply:not([inert]) textarea');
	const press = (init: KeyboardEventInit) => {
		document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { ...init, bubbles: true }));
		flushSync();
	};
	const write = (text: string) => {
		const area = box() as HTMLTextAreaElement;
		area.value = text;
		area.dispatchEvent(new Event('input', { bubbles: true }));
		flushSync();
	};
	await vi.waitFor(() => expect(row()).not.toBeNull());
	await tick();
	row()?.focus();
	press({ key: 'e' });
	expect(document.activeElement).toBe(box());
	write('写到一半');
	expect(hasUnsaved()).toBe(true);
	press({ key: 'Escape', isComposing: true });
	expect(box()).toBeTruthy();
	press({ key: 'Escape' });
	expect(box()).toBeFalsy();
	await vi.waitFor(() => expect(document.activeElement).toBe(row()));
	expect(row()?.textContent).toContain('接着回复');
	expect(hasUnsaved()).toBe(true);
	press({ key: 'e' });
	expect(box()?.value).toBe('写到一半');
	press({ key: 'Enter', ctrlKey: true });
	await vi.waitFor(() => expect(document.activeElement).toBe(row()));
	expect(api.commentReply).toHaveBeenCalledExactlyOnceWith('甲', { body: '写到一半' });
	expect(row()?.textContent).not.toContain('接着回复');
	expect(hasUnsaved()).toBe(false);
});
