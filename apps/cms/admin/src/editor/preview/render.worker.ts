/**
 * 预览用的渲染线程：共用渲染器带着 Shiki 与 KaTeX，放在主线程会卡住输入。
 * 输出已经由渲染器净化，主线程直接挂进影子树。
 */
import { createRenderer } from '@bakablog/markdown/render';
import { serve } from '../../lib/serve.worker.ts';
import type { RenderOutput, RenderRequest } from './protocol.ts';

const renderer = createRenderer({ sourceLines: true });

serve<RenderRequest, RenderOutput>(async ({ markdown, context }) => {
	const { html, headings } = await renderer.render(markdown, context);
	return { html, headings };
});
