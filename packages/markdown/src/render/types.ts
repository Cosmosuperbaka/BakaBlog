import type { Channel } from '@bakablog/contract';
import type { Root } from 'hast';
import type { ThemeRegistration } from 'shiki/core';

export interface MediaInfo {
	width: number;
	height: number;
}

export interface ResolvedImage {
	src: string;
	srcset?: string;
	sizes?: string;
	width?: number;
	height?: number;
	full?: string;
	placeholder?: string;
}

export interface PostCard {
	title: string;
	summary: string;
	channel: Channel;
	publishedAt: string;
	dateText: string;
}

export interface RenderContext {
	media?: ReadonlyMap<string, MediaInfo>;
	posts?: ReadonlyMap<string, PostCard>;
	siteHost?: string;
	/** 只接收去掉查询和片段的媒体路径。返回值由调用方生成。 */
	resolveImage?: (path: string, info: MediaInfo | undefined) => ResolvedImage;
}

export interface RenderOptions {
	sourceLines?: boolean;
	/** 受信任的排版钩子，直接操作最终输出的树。 */
	transform?: (tree: Root) => void | Promise<void>;
	themes?: { light: ThemeRegistration; dark: ThemeRegistration };
}

export interface Heading {
	depth: 2 | 3 | 4;
	id: string;
	text: string;
}

export interface Features {
	code: boolean;
	math: boolean;
	mermaid: boolean;
	video: boolean;
	spoiler: boolean;
	footnotes: boolean;
	gallery: boolean;
	table: boolean;
}

export interface RenderResult {
	html: string;
	headings: Heading[];
	features: Features;
}
