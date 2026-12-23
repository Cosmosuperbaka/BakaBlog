// @vitest-environment happy-dom

import type { ApiToken } from '@bakablog/contract';
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { confirmation } from '../components/ui/overlays.svelte.ts';
import { ApiError } from '../lib/api.ts';
import { api } from '../lib/app.ts';
import Tokens from '../pages/Tokens.svelte';
import { motionStage, resetStage } from './motion-stage.ts';
import { original } from './post.ts';

const token: ApiToken = {
	id: 'one',
	name: '写作助手',
	scopes: ['content:write', 'content:publish'],
	prefix: 'baka_1234',
	expiresAt: null,
	lastUsedAt: null,
	createdAt: '2026-01-01T00:00:00Z',
};
const { body: _body, ...summary } = original;
const scheduled = (title: string, scheduledBy: string) => ({
	...summary,
	id: title,
	title,
	status: 'scheduled' as const,
	scheduledAt: '2027-01-01T00:00:00Z',
	scheduledBy,
});

let app: ReturnType<typeof mount> | undefined;
const drop = vi.fn(async () => {});
beforeEach(() => {
	motionStage();
	drop.mockClear();
	api.tokenList = async () => ({ items: [token] });
	api.tokenDelete = drop;
});
afterEach(async () => {
	confirmation.current?.settle(false);
	if (app) await unmount(app);
	app = undefined;
	resetStage();
});

async function revoke(list: typeof api.postList) {
	const posts = vi.fn(list);
	api.postList = posts;
	app = mount(Tokens, { target: document.body });
	await vi.waitFor(() => expect(document.body.textContent).toContain(token.name));
	flushSync();
	[...document.querySelectorAll('button')]
		.find((node) => node.textContent.trim() === '吊销')
		?.click();
	await vi.waitFor(() => expect(posts).toHaveBeenCalledWith({ status: 'scheduled', limit: 100 }));
	await new Promise((resolve) => setTimeout(resolve));
	flushSync();
}

it('吊销前说清由它定时、仍会发布的文章，别人定的不算', async () => {
	const items = [scheduled('海边', token.name), scheduled('雨天', '站主')];
	await revoke(async () => ({ items, total: items.length }));
	expect(confirmation.current?.message).toContain('由它定时的《海边》仍会按时发布');
	expect(drop).not.toHaveBeenCalled();
	confirmation.current?.settle(true);
	await vi.waitFor(() => expect(drop).toHaveBeenCalledExactlyOnceWith(token.id));
});

it('没有定时的文章就不提；查不到时先不问，说明原因', async () => {
	await revoke(async () => ({ items: [], total: 0 }));
	expect(confirmation.current?.message).not.toContain('定时');
	confirmation.current?.settle(false);
	if (app) await unmount(app);
	await revoke(async () => {
		throw new ApiError(0, 'network', '网络请求失败');
	});
	expect(confirmation.current).toBeNull();
	expect(document.body.textContent).toContain('网络请求失败');
	expect(drop).not.toHaveBeenCalled();
});
