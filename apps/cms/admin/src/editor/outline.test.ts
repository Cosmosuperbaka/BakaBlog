import { expect, it } from 'vitest';
import { currentSection } from './outline';

it('光标所在章节取之前最近的标题', () => {
	const sections = [{ line: 2 }, { line: 6 }];
	expect([1, 2, 5, 6, 9].map((line) => currentSection(sections, line))).toEqual([-1, 0, 0, 1, 1]);
});
