import { describe, expect, it } from 'vitest';
import { diffLines, foldSame } from './diff.ts';

const kinds = (before: string, after: string) =>
	diffLines(before, after).map((line) => `${line.kind}:${line.text}`);

describe('diffLines', () => {
	it('相同的文字全是 same', () => {
		expect(kinds('甲\n乙', '甲\n乙')).toEqual(['same:甲', 'same:乙']);
	});

	it('中间改一行：先删后加，前后对齐', () => {
		expect(kinds('甲\n乙\n丙', '甲\n丁\n丙')).toEqual(['same:甲', 'del:乙', 'add:丁', 'same:丙']);
	});

	it('插入与删除各自带上两侧的行号', () => {
		const lines = diffLines('甲\n丙', '甲\n乙\n丙');
		expect(lines[1]).toEqual({ kind: 'add', text: '乙', old: null, new: 2 });
		expect(lines[2]).toEqual({ kind: 'same', text: '丙', old: 2, new: 3 });
		const removed = diffLines('甲\n乙\n丙', '甲\n丙');
		expect(removed[1]).toEqual({ kind: 'del', text: '乙', old: 2, new: null });
	});

	it('不相邻的两处改动之间保留公共行', () => {
		expect(kinds('a\nb\nc\nd\ne', 'a\nB\nc\nd\nE')).toEqual([
			'same:a',
			'del:b',
			'add:B',
			'same:c',
			'same:d',
			'del:e',
			'add:E',
		]);
	});
});

describe('foldSame', () => {
	it('远离改动的相同行折成一段', () => {
		const before = Array.from({ length: 20 }, (_, i) => `行${i}`).join('\n');
		const after = before.replace('行10', '改');
		const chunks = foldSame(diffLines(before, after), 2);
		expect(chunks[0]).toEqual({ kind: 'fold', count: 8 });
		expect(chunks.at(-1)).toEqual({ kind: 'fold', count: 7 });
		expect(chunks.filter((chunk) => chunk.kind !== 'fold')).toHaveLength(6);
	});
});
