import { describe, expect, it } from 'vitest';
import { blockKey, planPatch } from './patch';

describe('块的比对键', () => {
	it('不算源码行号', () => {
		expect(blockKey('<p data-line="3">甲</p>')).toBe(blockKey('<p data-line="12">甲</p>'));
		expect(blockKey('<ul data-line="1"><li data-line="2">乙</li></ul>')).toBe(
			'<ul><li>乙</li></ul>',
		);
	});

	it('内容不同时键不同', () => {
		expect(blockKey('<p data-line="3">甲</p>')).not.toBe(blockKey('<p data-line="3">乙</p>'));
	});
});

describe('按块更新的计划', () => {
	it('只改了中间一块：首尾都沿用', () => {
		expect(planPatch(['a', 'b', 'c', 'd'], ['a', 'b', 'x', 'd'])).toEqual([0, 1, -1, 3]);
	});

	it('在开头插入一块：后面的整体后移沿用', () => {
		expect(planPatch(['a', 'b', 'c'], ['n', 'a', 'b', 'c'])).toEqual([-1, 0, 1, 2]);
	});

	it('删掉一块', () => {
		expect(planPatch(['a', 'b', 'c'], ['a', 'c'])).toEqual([0, 2]);
	});

	it('挪动过的块也能沿用，每个旧块只用一次', () => {
		expect(planPatch(['a', 'b', 'c', 'd'], ['a', 'c', 'b', 'd'])).toEqual([0, 2, 1, 3]);
		expect(planPatch(['a', 'x', 'z'], ['a', 'x', 'x', 'z'])).toEqual([0, 1, -1, 2]);
	});

	it('重复的块按出现顺序配对', () => {
		expect(planPatch(['h', 'p', 'p', 'h'], ['h', 'p', 'q', 'p', 'h'])).toEqual([0, 1, -1, 2, 3]);
	});

	it('全换掉或一边为空', () => {
		expect(planPatch(['a', 'b'], ['c', 'd'])).toEqual([-1, -1]);
		expect(planPatch([], ['a'])).toEqual([-1]);
		expect(planPatch(['a'], [])).toEqual([]);
	});
});
