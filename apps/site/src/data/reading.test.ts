import { expect, it } from 'vitest';
import { readingLabel } from './reading.ts';

it('卡片只写时长，题头连字数', () => {
	const post = { words: 1858, readingMinutes: 4 };
	expect(readingLabel(post)).toBe('约 4 分钟');
	expect(readingLabel(post, true)).toBe('1,858 字 · 约 4 分钟');
});
