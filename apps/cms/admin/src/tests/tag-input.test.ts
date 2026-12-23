// @vitest-environment happy-dom

import { flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import TagInput from '../components/ui/TagInput.svelte';
import { motionStage, resetStage } from './motion-stage.ts';
import { liveProps } from './props.svelte.ts';

let app: ReturnType<typeof mount>;
let props: { value: string[]; suggestions: string[] };
let input: HTMLInputElement;

beforeEach(() => {
	motionStage();
	props = liveProps({ value: ['山'], suggestions: ['旅行', '读书'] });
	app = mount(TagInput, { target: document.body, props });
	flushSync();
	input = document.querySelector('input') as HTMLInputElement;
});
afterEach(async () => {
	await unmount(app);
	resetStage();
});
function type(text: string, init: InputEventInit = { inputType: 'insertText' }) {
	input.value = text;
	input.dispatchEvent(new InputEvent('input', { bubbles: true, ...init }));
	flushSync();
}
function press(key: string, init: KeyboardEventInit = {}) {
	const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
	input.dispatchEvent(event);
	flushSync();
	return event;
}
const tags = () => [...props.value];

it('打出逗号或顿号就收下，拼音没选成字时不收', () => {
	type('水');
	expect(tags()).toEqual(['山']);
	type('水、');
	expect(tags()).toEqual(['山', '水']);
	expect(input.value).toBe('');
	type("shu'ma，", { inputType: 'insertCompositionText', isComposing: true });
	expect(tags()).toEqual(['山', '水']);
	type('数码，', { inputType: 'insertCompositionText', isComposing: true });
	input.dispatchEvent(new Event('compositionend', { bubbles: true }));
	flushSync();
	expect(tags()).toEqual(['山', '水', '数码']);
	type('山,海，海');
	expect(tags()).toEqual(['山', '水', '数码', '海']);
});

it('没按回车就按保存键，手上这个先收下，快捷键照样往上传', () => {
	const above = vi.fn();
	document.body.addEventListener('keydown', above);
	type('海');
	const event = press('s', { ctrlKey: true });
	expect(tags()).toEqual(['山', '海']);
	expect(above).toHaveBeenCalledOnce();
	expect(event.defaultPrevented).toBe(false);
	type('湖');
	press('S', { metaKey: true });
	expect(tags()).toEqual(['山', '海', '湖']);
	// 别的快捷键不算。
	type('河');
	press('a', { ctrlKey: true });
	expect(tags()).toEqual(['山', '海', '湖']);
	document.body.removeEventListener('keydown', above);
});

it('从候选里选中的直接收下，自己打出同样的字要按回车', () => {
	type('旅行');
	expect(tags()).toEqual(['山']);
	press('Enter', { isComposing: true });
	expect(tags()).toEqual(['山']);
	press('Enter');
	expect(tags()).toEqual(['山', '旅行']);
	type('读书', { inputType: 'insertReplacementText' });
	expect(tags()).toEqual(['山', '旅行', '读书']);
});
