// @vitest-environment happy-dom

import type { Post, PostForm } from '@bakablog/contract';
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, expect, it, vi } from 'vitest';
import SaveStatus from '../components/post/SaveStatus.svelte';
import { confirmation } from '../components/ui/overlays.svelte.ts';
import { ApiError } from '../lib/api.ts';
import { admin, api } from '../lib/app.ts';
import { postBackup } from '../lib/post-backup.ts';
import { postEditor } from '../lib/post-editor.svelte.ts';
import { siteIndex } from '../lib/site-index.svelte.ts';
import PostEdit from '../pages/PostEdit.svelte';
import { resetStage } from './motion-stage.ts';
import { original, published, site } from './post.ts';
import { localBackups } from './storage.ts';

vi.mock('../components/Body.svelte', () => import('./fixtures/BodyFixture.svelte'));
vi.mock('../lib/app.ts', async () => {
	const { createClient } = await import('../lib/api.ts');
	return { api: createClient(), admin: { route: {}, list: { path: '/', top: 0 } } };
});

let app: ReturnType<typeof mount> | undefined;
afterEach(async () => {
	if (app) await unmount(app);
	app = undefined;
	resetStage();
	document.body.innerHTML = '';
});

const query = <T extends HTMLElement>(selector: string) => {
	const node = document.querySelector<T>(selector);
	if (!node) throw new Error(`页面上没有 ${selector}`);
	return node;
};
const field = (name: string) => query<HTMLInputElement>(`[name="${name}"]`);
const toggle = () => query('[aria-controls="post-settings"]');
const drawer = () => query('#post-settings');
const writing = () => query('main');
const opened = () => toggle().getAttribute('aria-expanded') === 'true';
function button(box: Element, text: string) {
	const found = [...box.querySelectorAll('button')].find((node) =>
		node.textContent?.includes(text),
	);
	if (!found) throw new Error(`没有「${text}」按钮`);
	return found;
}
function press(node: Element, key: string, init: KeyboardEventInit = {}) {
	node.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...init }));
	flushSync();
}

const blank: PostForm = {
	title: '',
	slug: '',
	category: '',
	body: '',
	tags: [],
	cover: null,
	summary: '',
	canonicalUrl: null,
	commentsEnabled: true,
};

/**
 * 打开一篇文章的编辑页，不给文章就是新写一篇。phone 是手机宽度，抽屉几乎盖住正文；
 * backup 是上次留在本机的正文。
 */
async function open(post: Post | null, { phone = false, backup = '' } = {}) {
	localBackups();
	if (backup)
		postBackup(post?.id ?? 'new', () => {}).write(post?.version ?? null, blank, {
			...blank,
			body: backup,
		});
	vi.stubGlobal('matchMedia', () => Object.assign(new EventTarget(), { matches: phone }));
	const scrolled: Element[] = [];
	Element.prototype.scrollIntoView = vi.fn(function (this: Element) {
		scrolled.push(this);
	});
	api.siteSettingsGet = vi.fn(async () => site);
	api.postGet = vi.fn(async () => post ?? original);
	api.mediaList = vi.fn(async () => ({ items: [], total: 0 }));
	api.postList = vi.fn(async () => ({ items: [], total: 0 }));
	const model = postEditor(api, post?.id ?? null);
	let loaded: Promise<unknown> | undefined;
	Object.assign(admin, {
		route: { page: 'edit', id: post?.id },
		openEditor: () => ({
			model,
			load() {
				loaded = model.load();
			},
			close() {},
		}),
	});
	app = mount(PostEdit, { target: document.body });
	flushSync();
	await loaded;
	flushSync();
	function type(name: 'title' | 'body' | 'slug', text: string) {
		const input = field(name);
		input.value = text;
		input.dispatchEvent(new Event('input', { bubbles: true }));
		flushSync();
	}
	return { model, scrolled, type };
}

const save = () => press(document.body, 's', { ctrlKey: true });
const refuse = (fields: Record<string, string>) =>
	vi.fn(async () => {
		throw new ApiError(400, 'invalid_input', '有字段填错了', fields);
	});

it('打开设置时焦点进到里面，按 Esc 收起并还给按钮', async () => {
	await open(original);
	toggle().focus();
	toggle().click();
	flushSync();
	expect(opened()).toBe(true);
	expect(document.activeElement).toBe(drawer());
	// 不是手机的宽度：抽屉旁边的正文还能接着写。
	expect(writing().inert).toBe(false);
	field('slug').focus();
	press(field('slug'), 'Escape');
	expect(opened()).toBe(false);
	expect(document.activeElement).toBe(toggle());
});

it('抽屉里弹出的对话框按 Esc，只关对话框', async () => {
	await open(original);
	toggle().click();
	flushSync();
	const dialog = document.createElement('dialog');
	drawer().append(dialog);
	press(dialog, 'Escape');
	expect(opened()).toBe(true);
});

it('手机上抽屉开着时底下的正文不能操作，点遮罩收起', async () => {
	await open(original, { phone: true });
	expect(writing().inert).toBe(false);
	toggle().click();
	flushSync();
	expect(writing().inert).toBe(true);
	query('.scrim').click();
	flushSync();
	expect(opened()).toBe(false);
	expect(writing().inert).toBe(false);
});

it('自动保存时设置里有栏目填错，只在按钮上记一笔，不打断正文', async () => {
	const { model, scrolled, type } = await open(original);
	api.postUpdate = refuse({ slug: '这个链接已经被别的文章占用' });
	type('body', '改过');
	field('body').focus();
	await model.save();
	flushSync();
	expect(opened()).toBe(false);
	expect(toggle().textContent).toContain('有要改的');
	expect(document.activeElement).toBe(field('body'));
	expect(scrolled).toEqual([]);
});

it('自己按下保存却没成，带到填错的那一栏', async () => {
	const { type } = await open(original);
	api.postUpdate = refuse({ slug: '这个链接已经被别的文章占用' });
	type('body', '改过');
	save();
	await vi.waitFor(() => expect(document.activeElement).toBe(field('slug')));
	expect(opened()).toBe(true);
});

it('没指明哪一栏的错误，收起抽屉去看说明', async () => {
	const { scrolled, type } = await open(published, { phone: true });
	api.postUpdate = vi.fn(async () => {
		throw new ApiError(503, 'internal', '服务器正忙');
	});
	type('body', '改过');
	toggle().click();
	flushSync();
	save();
	await vi.waitFor(() => expect(scrolled).toEqual([query('.alerts')]));
	expect(query('.alerts').textContent).toContain('服务器正忙');
	expect(opened()).toBe(false);
});

it('在设置里定时没成，也带到说明那里', async () => {
	const { scrolled } = await open(original, { phone: true });
	api.postSchedule = vi.fn(async () => {
		throw new ApiError(503, 'internal', '服务器正忙');
	});
	toggle().click();
	flushSync();
	button(drawer(), '选个时间定时发布').click();
	flushSync();
	button(drawer(), '定时发布').click();
	await vi.waitFor(() => expect(scrolled).toEqual([query('.alerts')]));
	expect(opened()).toBe(false);
});

it('写到一半撞上冲突，说明滑进视野并接住焦点，抽屉让开', async () => {
	const { model, scrolled, type } = await open(original, { phone: true });
	const latest = { ...original, version: 2, body: '别处改的' };
	api.postUpdate = vi.fn(async () => {
		throw new ApiError(409, 'conflict', '版本冲突', {}, 2);
	});
	type('body', '我改的');
	toggle().click();
	flushSync();
	field('slug').focus();
	api.postGet = vi.fn(async () => latest);
	await model.save();
	flushSync();
	const panel = query('.conflict');
	expect(scrolled).toEqual([panel]);
	expect(document.activeElement).toBe(panel);
	expect(panel.closest('[inert]')).toBeNull();
	expect(opened()).toBe(false);
	api.postUpdate = vi.fn(async () => ({ ...latest, version: 3, body: '我改的' }));
	button(panel, '用我的覆盖').click();
	await vi.waitFor(() => expect(document.activeElement).toBe(field('body')));
});

it('列出用过的地址，确认后去掉；有没更新的修改时先不让动，没成就说明', async () => {
	const { type, scrolled } = await open({ ...published, previousSlugs: ['harbor', 'pier'] });
	const former = () => query('[role="group"][aria-labelledby$="-label"]');
	const names = () =>
		[...former().querySelectorAll('li:not([inert]) code')].map((n) => n.textContent);
	const drop = (slug: string) => query<HTMLButtonElement>(`[aria-label="去掉旧地址「${slug}」"]`);
	// 最近用过的在前。
	expect(names()).toEqual(['pier', 'harbor']);
	api.postSlugRelease = vi.fn(async () => {
		throw new ApiError(0, 'network', '网络请求失败');
	});
	drop('harbor').click();
	expect(confirmation.current?.message).toContain('/posts/harbor/');
	expect(api.postSlugRelease).not.toHaveBeenCalled();
	confirmation.current?.settle(true);
	await vi.waitFor(() => expect(scrolled).toEqual([query('.alerts')]));
	expect(query('.alerts').textContent).toContain('网络请求失败');
	expect(names()).toEqual(['pier', 'harbor']);
	api.postSlugRelease = vi.fn(async () => ({ ...published, version: 5, previousSlugs: ['pier'] }));
	drop('harbor').click();
	confirmation.current?.settle(true);
	await vi.waitFor(() => expect(names()).toEqual(['pier']));
	expect(api.postSlugRelease).toHaveBeenCalledExactlyOnceWith(published.id, 'harbor');
	type('body', '还没更新的');
	expect(drop('pier').disabled).toBe(true);
	expect(former().textContent).toContain('先更新或撤销本地修改');
});

it('处理完备份就接着写：没有标题的回标题，手已经在别处的不抢', async () => {
	await open(null, { backup: '没写完' });
	// 浏览器里停用的区域留不住焦点，happy-dom 不管这个。
	(document.activeElement as HTMLElement).blur();
	button(query('.backups'), '另写一篇').click();
	flushSync();
	expect(document.activeElement).toBe(field('title'));
	if (app) await unmount(app);
	document.body.innerHTML = '';

	const { model } = await open(original, { backup: '没写完' });
	button(query('.bar'), '预览').focus();
	model.skipBackups();
	flushSync();
	expect(document.activeElement).toBe(button(query('.bar'), '预览'));
});

it('保存状态里要人处理的几种，按下去就到说明那里', () => {
	const explain = vi.fn();
	const words = (status: 'failed' | 'idle') => {
		app = mount(SaveStatus, {
			target: document.body,
			props: { status, saved: undefined, explain },
		});
		flushSync();
		return query('.words');
	};
	const failed = words('failed');
	failed.click();
	expect(failed.tagName).toBe('BUTTON');
	expect(explain).toHaveBeenCalledOnce();
	if (app) void unmount(app);
	expect(words('idle').tagName).toBe('SPAN');
});

/** 不另开线程，直接在这里跑线程里的代码；数据照样按线程之间的规矩复制一份。 */
class InlineWorker {
	onmessage?: (event: { data: unknown }) => void;
	constructor() {
		vi.stubGlobal('postMessage', (data: unknown) => this.onmessage?.({ data }));
	}
	postMessage(data: unknown) {
		self.onmessage?.({ data: structuredClone(data) } as MessageEvent);
	}
	terminate() {}
}

it('停笔后数字数、列大纲并检查；链接到正在写的这一篇不算失效', async () => {
	await import('../lib/review.worker.ts');
	vi.stubGlobal('Worker', InlineWorker);
	const { type } = await open({ ...original, cover: { mediaId: 'lost', alt: '' } });
	siteIndex.ready = true;
	type('slug', 'being-written');
	type('body', '## 海边\n\n见[这篇](/posts/being-written/)与[旧文](/posts/gone/)。');
	await vi.waitFor(() => {
		flushSync();
		expect(query('.count').textContent).toContain('8 字');
	});
	expect(query('[aria-current="true"]').textContent).toBe('海边');
	const issues = () =>
		[...drawer().querySelectorAll('[data-level="error"]')].map((node) => node.textContent);
	const cover = expect.stringContaining('封面图不在媒体库里');
	expect(issues()).toEqual([cover, expect.stringContaining('gone 不存在')]);
	type('body', '改好了');
	await vi.waitFor(() => {
		flushSync();
		expect(issues()).toEqual([cover]);
	});
});

it('服务器不会收的问题，发布与定时之前带到那一行去改；别的问题可以仍然继续', async () => {
	await import('../lib/review.worker.ts');
	vi.stubGlobal('Worker', InlineWorker);
	const { type } = await open(original);
	siteIndex.ready = true;
	api.postPublish = vi.fn(async () => ({ ...published, version: 2 }));
	api.postSchedule = vi.fn(async () => original);
	api.postUpdate = vi.fn(async (_id, { body }) => ({ ...original, body: body ?? '', version: 2 }));
	const reviewed = (text: string) =>
		vi.waitFor(() => {
			flushSync();
			expect(drawer().textContent).toContain(text);
		});
	const answer = async (title: string, yes: boolean) => {
		await vi.waitFor(() => expect(confirmation.current?.title).toBe(title));
		const { message, confirm } = confirmation.current ?? {};
		confirmation.current?.settle(yes);
		return `${message}｜${confirm}`;
	};

	type('body', '第一段\n\n![图](/media/lost/1.png)');
	await reviewed('不在媒体库里');
	button(query('.bar'), '发布').click();
	expect(await answer('现在还不能发布', true)).toBe(
		'第 3 行：图片 /media/lost/1.png 不在媒体库里。｜去改',
	);
	await vi.waitFor(() => expect(field('body').dataset.line).toBe('3'));

	toggle().click();
	flushSync();
	button(drawer(), '选个时间定时发布').click();
	flushSync();
	button(drawer(), '定时发布').click();
	await answer('现在还不能定时', false);
	expect(opened()).toBe(true);
	button(drawer(), '定时发布').click();
	await answer('现在还不能定时', true);
	await vi.waitFor(() => expect(opened()).toBe(false));

	type('body', '');
	await reviewed('正文是空的');
	button(query('.bar'), '发布').click();
	expect(await answer('现在还不能发布', true)).toBe('正文是空的。｜去改');

	type('body', '见[旧文](/posts/gone/)\n\n再见[一篇](/posts/lost/)');
	await reviewed('lost 不存在');
	button(query('.bar'), '发布').click();
	expect(await answer('还有问题没改，仍然发布？', false)).toBe(
		'第 1 行：站内链接指向的文章 gone 不存在或尚未发布。另外还有 1 处要改，都列在「发布前检查」里。｜仍然发布',
	);
	expect(api.postPublish).not.toHaveBeenCalled();
	expect(api.postSchedule).not.toHaveBeenCalled();
	button(query('.bar'), '发布').click();
	await answer('还有问题没改，仍然发布？', true);
	await vi.waitFor(() => expect(api.postPublish).toHaveBeenCalledOnce());
});
