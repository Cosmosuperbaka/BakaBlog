// @vitest-environment happy-dom

import type { LintIssue } from '@bakablog/contract';
import { flushSync, mount, tick, unmount } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CategoryList from '../components/CategoryList.svelte';
import CheckPanel from '../components/post/CheckPanel.svelte';
import SaveStatus from '../components/post/SaveStatus.svelte';
import { rowKeys } from '../lib/row-keys.ts';
import { motionStage, resetStage, setTokens } from './motion-stage.ts';
import { liveProps } from './props.svelte.ts';

const cleanups: (() => void)[] = [];
afterEach(() => {
	for (const cleanup of cleanups.splice(0)) cleanup();
	resetStage();
});

describe('没有编号的列表', () => {
	const read = (keys: ReturnType<typeof rowKeys>, length: number) =>
		Array.from({ length }, (_, index) => keys.at(index));

	it('挪动、删除、追加之后键仍跟着原来的条目', () => {
		const keys = rowKeys();
		const [a, b, c] = read(keys, 3);
		expect(new Set([a, b, c]).size).toBe(3);
		keys.move(2, 0);
		expect(read(keys, 3)).toEqual([c, a, b]);
		keys.remove(1);
		expect(read(keys, 2)).toEqual([c, b]);
		const [, , added] = read(keys, 3);
		// 删掉的键不能再发给新来的，否则界面会把新的一条当成旧的那条。
		expect([a, b, c]).not.toContain(added);
		expect(read(keys, 3)).toEqual([c, b, added]);
	});

	it('还没取过键的条目被挪动或删除时，键也对得上', () => {
		const moved = rowKeys();
		const [a, b] = read(moved, 2);
		moved.move(2, 0);
		const [first, ...others] = read(moved, 3);
		expect(others).toEqual([a, b]);
		expect([a, b]).not.toContain(first);
		const removed = rowKeys();
		const [kept] = read(removed, 1);
		removed.remove(1);
		expect(read(removed, 2)).toEqual([kept, 2]);
	});
});

const categories = (...names: string[]) => names.map((name) => ({ name, from: name }));

describe('分类排序', () => {
	const names = () => [...document.querySelectorAll('input')].map((input) => input.value);
	const focused = () => document.activeElement?.getAttribute('aria-label');
	async function press() {
		(document.activeElement as HTMLElement).click();
		await tick();
		await tick();
	}

	it('连续上移时焦点跟着同一个分类，移到顶后落到「下移」', async () => {
		const props = liveProps({ value: categories('甲', '乙', '丙', '丁'), errors: {} });
		const app = mount(CategoryList, { target: document.body, props });
		cleanups.push(() => void unmount(app));
		flushSync();
		const row = document.querySelectorAll('li')[2];
		document.querySelector<HTMLElement>('[aria-label="上移「丙」"]')?.focus();
		await press();
		expect(names()).toEqual(['甲', '丙', '乙', '丁']);
		expect(focused()).toBe('上移「丙」');
		expect(row?.contains(document.activeElement)).toBe(true);
		await press();
		expect(names()).toEqual(['丙', '甲', '乙', '丁']);
		expect(focused()).toBe('下移「丙」');
		expect(row?.contains(document.activeElement)).toBe(true);
	});

	it('末行还在淡出时添加分类，光标进新的那一行', async () => {
		const stage = motionStage();
		setTokens({ '--t-2': '260ms', '--t-3': '420ms', '--ease-slide': 'linear' });
		const props = liveProps({ value: categories('甲', '乙'), errors: {} });
		const app = mount(CategoryList, { target: document.body, props });
		cleanups.push(() => void unmount(app));
		flushSync();
		stage.frame();
		document.querySelector<HTMLElement>('[aria-label="去掉「乙」"]')?.click();
		await tick();
		await tick();
		expect(document.querySelectorAll('li[inert]')).toHaveLength(1);
		document.querySelector<HTMLElement>('[name="categories"]')?.click();
		await tick();
		await tick();
		expect(document.activeElement?.getAttribute('aria-label')).toBe('第 2 个分类');
		expect(document.activeElement?.closest('[inert]')).toBeNull();
	});
});

describe('内容没变就一点不动', () => {
	it('保存状态只是「几分钟前」走了一格时原地换字，状态真的变了才重新显现', () => {
		vi.useFakeTimers({ now: new Date('2026-01-01T00:02:00Z') });
		const props = liveProps<{ status: 'idle' | 'pending'; saved: string; explain: () => void }>({
			status: 'idle',
			saved: '2026-01-01T00:00:00Z',
			explain: vi.fn(),
		});
		const app = mount(SaveStatus, { target: document.body, props });
		cleanups.push(() => void unmount(app));
		flushSync();
		const words = () => document.querySelector('.words');
		const before = words();
		const icon = before?.querySelector('svg');
		expect(before?.textContent).toContain('2 分钟前');
		vi.advanceTimersByTime(60_000);
		flushSync();
		expect(words()?.textContent).toContain('3 分钟前');
		expect(words()).toBe(before);
		expect(words()?.querySelector('svg')).toBe(icon);
		props.status = 'pending';
		flushSync();
		expect(words()?.textContent).toContain('有改动');
		expect(words()).not.toBe(before);
	});

	it('检查结果只是行号变了时条目不重建，改好一条只少那一条', () => {
		const issue = (code: string, line: number): LintIssue => ({
			level: 'warning',
			code,
			message: code,
			line,
		});
		const props = liveProps({
			issues: [issue('alt', 3), issue('alt', 8), issue('link', 12)],
			onlocate: vi.fn(),
		});
		const app = mount(CheckPanel, { target: document.body, props });
		cleanups.push(() => void unmount(app));
		flushSync();
		const items = () => [...document.querySelectorAll('li')];
		const lines = () => items().map((item) => item.querySelector('.line')?.textContent);
		const before = items();
		expect(lines()).toEqual(['第 3 行', '第 8 行', '第 12 行']);
		props.issues = [issue('alt', 5), issue('alt', 10), issue('link', 14)];
		flushSync();
		expect(lines()).toEqual(['第 5 行', '第 10 行', '第 14 行']);
		for (const [index, item] of items().entries()) expect(item).toBe(before[index]);
		items()[2]?.querySelector('button')?.click();
		expect(props.onlocate).toHaveBeenCalledExactlyOnceWith(14);
		props.issues = [issue('alt', 5), issue('alt', 10)];
		flushSync();
		expect(items()).toHaveLength(2);
		for (const [index, item] of items().entries()) expect(item).toBe(before[index]);
	});

	it('同一种问题太多时先列三处，展开后焦点在刚露出来的那一处', async () => {
		const repeat = (code: string, count: number): LintIssue[] =>
			Array.from({ length: count }, (_, at) => ({
				level: 'warning',
				code,
				message: code,
				line: at + 1,
			}));
		const app = mount(CheckPanel, {
			target: document.body,
			props: { issues: [...repeat('alt', 6), ...repeat('link', 4)], onlocate: vi.fn() },
		});
		cleanups.push(() => void unmount(app));
		flushSync();
		const rows = (code: string) =>
			[...document.querySelectorAll('li')]
				.map((item) => item.querySelector('button')?.textContent)
				.filter((text) => text?.startsWith(code) || text?.startsWith('还有'));
		expect(rows('alt')).toEqual([
			'alt\u2002第 1 行',
			'alt\u2002第 2 行',
			'alt\u2002第 3 行',
			'还有 3 处同样的问题',
		]);
		expect(rows('link')).toContain('link\u2002第 4 行');
		[...document.querySelectorAll('button')]
			.find((button) => button.textContent?.startsWith('还有'))
			?.click();
		await vi.waitFor(() => expect(document.activeElement?.textContent).toBe('alt\u2002第 4 行'));
		expect(rows('alt')).toHaveLength(6);
	});
});
