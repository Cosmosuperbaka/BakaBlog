// @vitest-environment happy-dom

import { flushSync, mount, tick, unmount } from 'svelte';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import Body from '../components/Body.svelte';
import { toaster } from '../components/ui/overlays.svelte.ts';
import type { MakeSurface } from '../editor/surfaces.ts';
import type { EditorMode, Surface, SurfaceHost } from '../editor/types.ts';
import { api } from '../lib/app.ts';
import { liveProps } from './props.svelte.ts';

vi.mock('../lib/app.ts', async () => ({
	api: (await import('../lib/api.ts')).createClient(),
	admin: { readerOrigin: null },
}));
const loadSurface = vi.hoisted(() => vi.fn<(mode: EditorMode) => Promise<MakeSurface>>());
vi.mock('../editor/surfaces.ts', () => ({ loadSurface, prefetchSurface: vi.fn() }));

/** 只看挂了没有、撤了没有、正文是什么的编辑面。 */
let host: SurfaceHost;
const fake =
	(name: string): MakeSurface =>
	(parent, text, given) => {
		host = given;
		parent.textContent = `${name}：${text}`;
		return new Proxy({} as Surface, { get: () => () => {} });
	};
const shown = () => document.querySelector('.surface')?.textContent;

beforeEach(() => {
	api.mediaList = vi.fn().mockResolvedValue({ items: [], total: 0 });
	api.postList = vi.fn().mockResolvedValue({ items: [], total: 0 });
	loadSurface.mockReset();
});
let app: ReturnType<typeof mount>;
afterEach(() => unmount(app));

async function open() {
	loadSurface.mockResolvedValueOnce(fake('可视'));
	const props = liveProps<{ value: string; mode: EditorMode }>({ value: '正文', mode: 'visual' });
	app = mount(Body, { target: document.body, props });
	await vi.waitFor(() => expect(shown()).toBe('可视：正文'), { timeout: 15000 });
	return props;
}

it('切换编辑方式时先留着原来的，取回来再换，途中写的字带过去', async () => {
	const props = await open();
	const gate = Promise.withResolvers<MakeSurface>();
	loadSurface.mockReturnValueOnce(gate.promise);
	props.mode = 'source';
	flushSync();
	expect(loadSurface).toHaveBeenLastCalledWith('source');
	expect(shown()).toBe('可视：正文');
	host.change('正文接着写');
	gate.resolve(fake('源码'));
	await gate.promise;
	await tick();
	expect(shown()).toBe('源码：正文接着写');
});

it('另一种没取回来就留在原来的方式，说明原因；再切一次还会去取', async () => {
	const props = await open();
	const said = toaster.items.length;
	loadSurface.mockRejectedValueOnce(new Error('断网'));
	props.mode = 'source';
	flushSync();
	await vi.waitFor(() => expect(props.mode).toBe('visual'));
	expect(shown()).toBe('可视：正文');
	expect(toaster.items.length).toBe(said + 1);
	loadSurface.mockResolvedValueOnce(fake('源码'));
	props.mode = 'source';
	flushSync();
	await vi.waitFor(() => expect(shown()).toBe('源码：正文'));
});
