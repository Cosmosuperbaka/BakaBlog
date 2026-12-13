import { readFileSync } from 'node:fs';
import type { Content } from './render.ts';
import { createData, type SiteData } from './views.ts';

export { buildHead, jsonLd } from './head.ts';
export { type Camera, type ImageView, srcset } from './images.ts';
export type { PostItem } from './render.ts';
export { absolute, segment, urls } from './urls.ts';
export type { Discussion, SiteData } from './views.ts';

let data: SiteData | undefined;
export function getData() {
	if (!data) {
		const content: Content = JSON.parse(readFileSync('.cache/content.json', 'utf8'));
		data = createData(content, process.env.PUBLIC_CMS_URL || import.meta.env?.PUBLIC_CMS_URL);
	}
	return data;
}
