import type { Element } from 'hast';
import { limits } from './budget.ts';

type Diagram = { svg: Element } | { error: string; line?: number };

// 预览、构建和发布前检查共用失败边界。不要把插件的原始消息或源码片段插入属性。
export async function drawDiagram(source: string): Promise<Diagram> {
	if (source.length > limits.mermaidChars)
		return { error: `图表源码超过 ${limits.mermaidChars} 个字符` };
	try {
		const { renderDiagram } = await import('./mermaid.ts');
		return { svg: await renderDiagram(source) };
	} catch (error) {
		if (error instanceof Error && 'code' in error) {
			switch (error.code) {
				case 'UNSUPPORTED_DIAGRAM':
					return { error: '暂不支持这种图表' };
				case 'LIMIT':
					return { error: '图表过于复杂，请拆成几张图' };
				case 'SYNTAX': {
					const line = 'line' in error && typeof error.line === 'number' ? error.line : 0;
					const column = 'column' in error && typeof error.column === 'number' ? error.column : 0;
					if (line > 0)
						return { error: `图表第 ${line} 行${column ? `第 ${column} 列` : ''}有语法错误`, line };
					return { error: '图表有语法错误' };
				}
			}
		}
		return { error: '图表渲染失败' };
	}
}
