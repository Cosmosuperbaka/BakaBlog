import type { SubsetFile } from '@bakablog/design/fonts';

/** 散列由字体管线生成。首帧脚本知道读者的偏好，只预加载其中一片。 */
export function withFontPreload(
	html: string,
	files: readonly Pick<SubsetFile, 'id' | 'weight' | 'url'>[],
	hasBody: boolean,
) {
	const anchor = '<script data-early';
	if (!html.includes(anchor)) throw new Error('页面里找不到首帧脚本');
	const fonts: Record<string, string> = {};
	for (const { id, weight, url } of files) {
		if (id === 'shared') fonts[`serif${weight}`] = url;
		if (id === 'page') fonts[`serif${weight}`] ??= url;
		if (hasBody && id === 'kai') fonts[`kai${weight}`] = url;
	}
	return html.replace(anchor, `${anchor}='${JSON.stringify(fonts)}'`);
}
