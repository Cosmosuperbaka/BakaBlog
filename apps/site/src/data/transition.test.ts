import { expect, it } from 'vitest';
import { transitionNames } from './transition.ts';

it('共享元素名只含合法的标识符字符，不同文章不重名', () => {
	const names = transitionNames('a b/中');
	expect(names.title).toMatch(/^ui-post-title-[0-9a-f]+$/u);
	expect(names.flower).toMatch(/^ui-post-flower-[0-9a-f]+$/u);
	expect(transitionNames('a').title).not.toBe(transitionNames('b').title);
});
