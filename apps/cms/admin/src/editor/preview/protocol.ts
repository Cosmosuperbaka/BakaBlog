import type { Heading, MediaInfo, PostCard } from '@bakablog/markdown/render';

/** 发给渲染线程的请求。只带能结构化克隆的数据，所以没有 resolveImage。 */
export interface RenderRequest {
	id: number;
	markdown: string;
	context: {
		media?: ReadonlyMap<string, MediaInfo>;
		posts?: ReadonlyMap<string, PostCard>;
	};
}

export type RenderResponse =
	| { id: number; ok: true; html: string; headings: Heading[] }
	| { id: number; ok: false; message: string };
