// @vitest-environment happy-dom

import type { CommentListItem, Media, PostSummary } from '@bakablog/contract';
import { type Component, flushSync, mount, tick, unmount } from 'svelte';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import PageHead from '../components/shell/PageHead.svelte';
import { createAdmin } from '../lib/admin.svelte.ts';
import { ApiError } from '../lib/api.ts';
import { admin, api } from '../lib/app.ts';
import Activity from '../pages/Activity.svelte';
import Comments from '../pages/Comments.svelte';
import MediaPage from '../pages/Media.svelte';
import Posts from '../pages/Posts.svelte';
import { motionStage, resetStage } from './motion-stage.ts';
import { memoryStorage } from './storage.ts';

const place = vi.hoisted(() => ({ search: '', version: 0 }));
vi.mock('../lib/app.ts', async () => ({
	api: (await import('../lib/api.ts')).createClient(),
	admin: {
		route: { page: 'posts' },
		summary: { stats: null, task: { busy: false }, load: async () => {} },
		query: () => new URLSearchParams(place.search),
		annotate: vi.fn((query: URLSearchParams) => {
			place.search = String(query);
		}),
		get version() {
			return place.version;
		},
	},
}));

const time = '2026-01-01T00:00:00Z';
const post: PostSummary = {
	id: 'one',
	version: 1,
	slug: 'one',
	title: '日记',
	summary: '',
	category: '生活',
	tags: [],
	cover: null,
	status: 'draft',
	origin: 'manual',
	commentsEnabled: true,
	canonicalUrl: null,
	previousSlugs: [],
	scheduledAt: null,
	scheduledBy: null,
	publishedAt: null,
	createdAt: time,
	updatedAt: time,
	deletedAt: null,
	words: 1,
	readingMinutes: 1,
} as unknown as PostSummary;
const comment: CommentListItem = {
	id: 'one',
	postId: null,
	postTitle: null,
	postStatus: null,
	parentId: null,
	parentNickname: null,
	floor: 1,
	body: '留言',
	status: 'pending',
	canSpamSource: false,
	nickname: '访客',
	isOwner: false,
	createdAt: time,
	website: null,
};
const image: Media = {
	id: 'image',
	filename: 'a.png',
	mime: 'image/png',
	size: 10,
	width: 1,
	height: 1,
	path: '/media/image/a.png',
	sha256: '0'.repeat(64),
	createdAt: time,
};
const record = {
	id: 'a',
	actor: '站主',
	subject: '日记',
	subjectId: null,
	action: 'auth.login' as const,
	createdAt: time,
};

let app: ReturnType<typeof mount> | undefined;
const show = (page: Component) => {
	app = mount(page, { target: document.body });
	flushSync();
};
const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)];
const button = (name: string) => {
	const found = all('button').find(
		(node) => (node.getAttribute('aria-label') ?? node.textContent.trim()) === name,
	);
	if (!found) throw new Error(`没有「${name}」这个按钮`);
	return found;
};
const settled = () => vi.waitFor(() => expect(all('[aria-busy="true"]')).toEqual([]));

beforeEach(() => {
	motionStage();
	Object.assign(place, { search: '', version: 0 });
	vi.mocked(admin.annotate).mockClear();
});
afterEach(async () => {
	if (app) await unmount(app);
	app = undefined;
	resetStage();
});

it.each([
	['文章', Posts, 'postList', post, '日记'],
	['留言', Comments, 'commentList', comment, '访客'],
	['媒体库', MediaPage, 'mediaList', image, 'a.png'],
	['操作记录', Activity, 'activityList', record, '日记'],
] as const)(
	'%s读不到时原因只说一遍，不当成没有内容，重试读的还是那一页',
	async (_, page, name, item, text) => {
		const read = vi.fn().mockRejectedValue(new ApiError(503, 'internal', '数据库正忙'));
		Object.assign(api, { [name]: read });
		place.search = 'page=2';
		show(page as Component);
		await vi.waitFor(() => expect(all('[role="alert"]')).toHaveLength(1));
		expect(document.body.textContent).toContain('数据库正忙');
		expect(document.body.textContent).not.toMatch(/还没有|没有符合|是空的|没有待审/);
		expect(all('nav[aria-label="分页"]')).toEqual([]);

		const { limit, offset } = read.mock.calls[0]?.[0] ?? {};
		expect(offset).toBe(limit);
		read.mockResolvedValue({ items: [item], total: offset + 1, posts: [] });
		button('重试').click();
		await vi.waitFor(() => expect(document.body.textContent).toContain(text));
		expect(read).toHaveBeenLastCalledWith(expect.objectContaining({ offset }));
		expect(all('[role="alert"]')).toEqual([]);

		// 已经有内容时再出错，也只有一处。
		read.mockRejectedValue(new ApiError(503, 'internal', '数据库正忙'));
		button('第 1 页').click();
		await vi.waitFor(() => expect(all('[role="alert"]')).toHaveLength(1));
		expect(document.body.textContent).toContain(text);
	},
);

it('翻页之后从新一页的开头看起，地址跟着变', async () => {
	Object.assign(api, {
		postList: vi.fn(async ({ offset = 0 } = {}) => ({
			items: [{ ...post, id: `p${offset}`, title: `从第 ${offset} 篇起` }],
			total: 45,
		})),
	});
	show(Posts as Component);
	await vi.waitFor(() => button('第 3 页'));
	const list = all('[role="group"][tabindex="-1"]')[0] as HTMLElement;
	const scroll = vi.fn();
	list.scrollIntoView = scroll;
	list.getBoundingClientRect = () => ({ top: -800 }) as DOMRect;
	button('第 3 页').click();
	await vi.waitFor(() => expect(document.activeElement).toBe(list));
	expect(document.body.textContent).toContain('从第 40 篇起');
	expect(list.getAttribute('aria-label')).toBe('第 3 页');
	expect(scroll).toHaveBeenCalledExactlyOnceWith({ block: 'start' });
	expect(place.search).toBe('page=3');
	// 列表顶端本来就看得见，不必再滚。
	list.getBoundingClientRect = () => ({ top: 120 }) as DOMRect;
	button('第 2 页').click();
	await vi.waitFor(() => expect(place.search).toBe('page=2'));
	expect(scroll).toHaveBeenCalledOnce();
});

it('搜索停笔才查，拼音没选成字时不查，回车马上查', async () => {
	const read = vi.fn(async () => ({ items: [post], total: 1 }));
	Object.assign(api, { postList: read });
	show(Posts as Component);
	await settled();
	vi.useFakeTimers();
	const box = document.querySelector<HTMLInputElement>('input[type="search"]') as HTMLInputElement;
	const fire = (type: string) => box.dispatchEvent(new Event(type, { bubbles: true }));
	const type = (value: string) => {
		box.value = value;
		fire('input');
	};
	read.mockClear();
	type('b');
	await vi.advanceTimersByTimeAsync(300);
	type('ba');
	await vi.advanceTimersByTimeAsync(300);
	expect(read).not.toHaveBeenCalled();
	fire('compositionstart');
	type("ba'ka");
	await vi.advanceTimersByTimeAsync(5000);
	expect(read).not.toHaveBeenCalled();
	type('笨蛋');
	fire('compositionend');
	await vi.advanceTimersByTimeAsync(400);
	expect(read).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ q: '笨蛋' }));
	type('');
	document.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
	expect(read).toHaveBeenCalledTimes(2);
	await vi.advanceTimersByTimeAsync(5000);
	expect(read).toHaveBeenCalledTimes(2);
});

it('按来源与状态筛过的留言从地址里照原样打开，刷新留在原来那一页', async () => {
	const read = vi.fn(async () => ({
		items: [comment],
		total: 61,
		posts: [{ id: 'p', title: '日记' }],
	}));
	Object.assign(api, { commentList: read });
	place.search = 'status=all&postId=p&page=3';
	show(Comments as Component);
	await settled();
	expect(read).toHaveBeenLastCalledWith({ postId: 'p', limit: 20, offset: 40 });
	expect(document.querySelector<HTMLSelectElement>('select[name="postId"]')).toBeTruthy();
	button('刷新').click();
	flushSync();
	await settled();
	expect(read).toHaveBeenLastCalledWith({ postId: 'p', limit: 20, offset: 40 });
	expect(place.search).toBe('status=all&postId=p&page=3');
});

it('留言页刚打开，按 J 就到第一条；在输入框里打字不算', async () => {
	Object.assign(api, {
		commentList: vi.fn(async () => ({ items: [comment], total: 1, posts: [] })),
	});
	show(Comments as Component);
	await settled();
	await tick();
	const press = (target: EventTarget, key: string) =>
		target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
	const field = document.body.appendChild(document.createElement('input'));
	press(field, 'j');
	expect(document.activeElement).toBe(document.body);
	press(document.body, 'a');
	expect(document.activeElement).toBe(document.body);
	press(document.body, 'j');
	expect((document.activeElement as HTMLElement).dataset.comment).toBe('one');
});

it('换到新的一页焦点交给页题，头一次打开不抢', () => {
	const title = () => document.querySelector('h1');
	const open = () => mount(PageHead, { target: document.body, props: { title: '留言' } });
	app = open();
	flushSync();
	expect(document.activeElement).toBe(document.body);
	void unmount(app);
	place.version = 1;
	app = open();
	flushSync();
	expect(document.activeElement).toBe(title());
});

it('点「← 文章」这样带着位置的链接，新开的一页落在离开时的地方', () => {
	const location = new URL('https://example.com/posts/one');
	const browser = {
		location,
		history: {
			state: null,
			pushState: (_: unknown, __: string, path: string) => {
				location.href = new URL(path, location).href;
			},
		},
		scrollY: 0,
		sessionStorage: memoryStorage().storage,
	};
	const real = createAdmin(browser as unknown as Window);
	const link = document.body.appendChild(document.createElement('a'));
	link.addEventListener('click', real.click);
	link.href = 'https://example.com/?status=draft';
	link.dataset.top = '640';
	link.click();
	expect(location.search).toBe('?status=draft');
	expect(real.top).toBe(640);
	delete link.dataset.top;
	link.href = 'https://example.com/comments';
	link.click();
	expect(real.top).toBe(0);
});
