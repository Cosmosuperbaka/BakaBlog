import type { Heading, RenderContext } from '@bakablog/markdown/render';

/** 发给渲染线程的请求。 */
export interface RenderRequest {
	markdown: string;
	context: RenderContext;
}

export interface RenderOutput {
	html: string;
	headings: Heading[];
}
