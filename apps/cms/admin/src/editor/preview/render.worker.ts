/// <reference lib="webworker" />
/**
 * 预览用的渲染线程：共用渲染器带着 Shiki 与 KaTeX，放在主线程会卡住输入。
 * 输出已经由渲染器净化，主线程直接挂进影子树。
 */
import { createRenderer } from '@bakablog/markdown/render';
import type { RenderRequest, RenderResponse } from './protocol.ts';

const renderer = createRenderer({ sourceLines: true });

self.onmessage = async ({ data }: MessageEvent<RenderRequest>) => {
	let reply: RenderResponse;
	try {
		const result = await renderer.render(data.markdown, data.context);
		reply = { id: data.id, ok: true, html: result.html, headings: result.headings };
	} catch (error) {
		reply = {
			id: data.id,
			ok: false,
			message: error instanceof Error ? error.message : String(error),
		};
	}
	self.postMessage(reply);
};
