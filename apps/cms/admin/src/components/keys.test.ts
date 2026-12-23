import { expect, it, vi } from 'vitest';
import { isSaveKey } from './keys.ts';

function press(keys: Partial<KeyboardEvent>) {
	const preventDefault = vi.fn();
	const event = { key: 's', preventDefault, ...keys } as unknown as KeyboardEvent;
	return { hit: isSaveKey(event), preventDefault };
}

it('保存键认 Ctrl 与 Cmd，大写锁定也算；认出来才拦下浏览器的保存网页', () => {
	for (const keys of [{ ctrlKey: true }, { metaKey: true }, { ctrlKey: true, key: 'S' }]) {
		const { hit, preventDefault } = press(keys);
		expect(hit).toBe(true);
		expect(preventDefault).toHaveBeenCalledOnce();
	}
	for (const keys of [
		{},
		{ ctrlKey: true, shiftKey: true },
		{ ctrlKey: true, altKey: true },
		{ ctrlKey: true, key: 'a' },
		// 已经有别处处理过的不再重复保存。
		{ ctrlKey: true, defaultPrevented: true },
	]) {
		const { hit, preventDefault } = press(keys);
		expect(hit).toBe(false);
		expect(preventDefault).not.toHaveBeenCalled();
	}
});
