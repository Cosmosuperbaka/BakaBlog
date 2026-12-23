import { h } from 'hastscript';
import { limits } from './budget.ts';
import { parseFragment } from './html.ts';
import { text } from './inline.ts';

/** KaTeX 用这个颜色标出它不支持的命令。故意不是合法颜色，正文里写不出一样的。 */
const unsupported = 'un-supported';

/**
 * 排一个公式。写错、用到不支持的命令、太长或套得太深时带上 data-error，里面是源码。
 * 渲染与发布前检查共用，两边的结论总是一样。
 */
export async function drawFormula(value: string, displayMode: boolean) {
	const wrapper = h(displayMode ? 'div.md-math' : 'span.md-math-inline');
	if (value.length > limits.mathChars) return failed();
	const katex = await import('katex');
	try {
		const html = katex.default.renderToString(value, {
			displayMode,
			trust: false,
			throwOnError: true,
			errorColor: unsupported,
			// 汉字、行尾注释这些 LaTeX 不认、KaTeX 排得出来的都放行。
			strict: 'ignore',
			maxSize: limits.mathSize,
			maxExpand: limits.mathExpand,
		});
		const children = parseFragment(html);
		const stack = children.map((node) => ({ node, depth: 1 }));
		for (let entry = stack.pop(); entry; entry = stack.pop()) {
			const { node, depth } = entry;
			if (node.type !== 'element') continue;
			// 太深的树后面复制与输出时都会耗尽调用栈。
			if (depth > limits.mathDepth) return failed();
			const { style } = node.properties;
			if (typeof style === 'string') {
				if (style.includes(unsupported)) return failed();
				for (const match of style.matchAll(/([+-]?(?:\d*\.\d+|\d+)(?:e[+-]?\d+)?)em\b/gi))
					if (Math.abs(Number(match[1])) > limits.mathEm) return failed();
			}
			for (const child of node.children) stack.push({ node: child, depth: depth + 1 });
		}
		for (const child of children)
			if (child.type === 'element' || child.type === 'text') wrapper.children.push(child);
	} catch (error) {
		// 括号套得太深时 KaTeX 自己就会耗尽调用栈。
		if (!(error instanceof katex.default.ParseError || error instanceof RangeError)) throw error;
		return failed();
	}
	return wrapper;
	function failed() {
		wrapper.properties.dataError = '';
		wrapper.children = [text(value)];
		return wrapper;
	}
}
