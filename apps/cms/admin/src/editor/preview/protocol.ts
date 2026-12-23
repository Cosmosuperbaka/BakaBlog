import type { Heading, MediaInfo, PostCard } from '@bakablog/markdown/render';

/** 发给渲染线程的请求。只带能结构化克隆的数据，所以没有 resolveImage。 */
export interface RenderRequest {
	markdown: string;
	context: {
		media?: ReadonlyMap<string, MediaInfo>;
		posts?: ReadonlyMap<string, PostCard>;
	};
}

export interface RenderOutput {
	html: string;
	headings: Heading[];
}
