// @vitest-environment svelte-client

import { flushSync, tick } from 'svelte';
import { expect, it } from 'vitest';
import { hasUnsaved } from '../lib/leave-guard.svelte.ts';
import { trackForm } from './watch.svelte.ts';

it('只在被提交的字段变化时算有改动，换掉表单对象后重取基线，销毁后不再登记', async () => {
	const watched = trackForm({ text: '原文', fact: 1 });
	await tick();
	expect(watched.tracker.dirty).toBe(false);
	watched.form.fact = 2;
	flushSync();
	expect(watched.tracker.dirty).toBe(false);
	watched.form.text = '改过';
	flushSync();
	expect(watched.tracker.dirty).toBe(true);
	expect(hasUnsaved()).toBe(true);
	watched.replace({ text: '改过', fact: 2 });
	await tick();
	expect(watched.tracker.dirty).toBe(false);
	watched.form.text = '又改';
	flushSync();
	expect(hasUnsaved()).toBe(true);
	watched.stop();
	expect(hasUnsaved()).toBe(false);
});
