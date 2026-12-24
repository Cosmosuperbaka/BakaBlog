import { readFileSync } from 'node:fs';
import type { Content } from './render.ts';
import { createData, type SiteData } from './views.ts';

export { buildHead, jsonLd } from './head.ts';
export type { ImageView } from './images.ts';
export { picture } from './pictures.ts';
export type { PostItem } from './render.ts';
export { absolute, urls } from './urls.ts';
export type { Discussion, PostView, SiteData, VisitTarget } from './views.ts';

let data: SiteData | undefined;
export function getData() {
	if (!data) {
		const content: Content = JSON.parse(readFileSync('.cache/content.json', 'utf8'));
		data = createData(content);
	}
	return data;
}
