/** 编辑器读正文用的语法树，写法与前台渲染同源。 */
import { OverBudget } from './render/budget.ts';
import { parseSource as read } from './render/parse.ts';

export { pairMarks } from './render/inline.ts';

/** 写得太复杂时返回 null，调用方应整篇按原文处理。 */
export function parseSource(markdown: string) {
	try {
		return read(markdown);
	} catch (error) {
		if (error instanceof OverBudget) return null;
		throw error;
	}
}
