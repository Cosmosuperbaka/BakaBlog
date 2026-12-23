// @vitest-environment happy-dom

import { flushSync, mount, unmount } from 'svelte';
import { afterEach, expect, it, vi } from 'vitest';
import Body from '../components/Body.svelte';
import type { EditorMode } from '../editor/types.ts';
import { api } from '../lib/app.ts';

vi.mock('../lib/app.ts', async () => ({
	api: (await import('../lib/api.ts')).createClient(),
	admin: { readerOrigin: null },
}));

api.mediaList = vi.fn().mockResolvedValue({ items: [], total: 0 });
api.postList = vi.fn().mockResolvedValue({ items: [], total: 0 });
let app: ReturnType<typeof mount>;
afterEach(() => unmount(app));

const areas = { visual: '.ProseMirror', source: '.cm-content' };

it.each(['visual', 'source'] as const)(
	'%s 编辑面按需加载完成后，可编辑区带上字段名与标签关联，Feedback 才定位得到正文',
	async (mode: EditorMode) => {
		app = mount(Body, { target: document.body, props: { value: '正文', mode } });
		flushSync();
		const area = await vi.waitFor(
			() => {
				const found = document.querySelector(areas[mode]);
				if (!found) throw new Error('编辑器还没加载好');
				return found;
			},
			{ timeout: 15000 },
		);
		expect(document.querySelectorAll('[contenteditable="true"]')).toHaveLength(1);
		expect(area.getAttribute('name')).toBe('body');
		expect(document.getElementsByName('body')[0]).toBe(area);
		const label = area.getAttribute('aria-labelledby');
		expect(label && document.getElementById(label)?.textContent).toBe('正文');
	},
	20000,
);
