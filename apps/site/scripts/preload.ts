/**
 * 每页只预加载一个字体文件：全站共用的宋体子集。它是正文用字的大头，又跨页缓存，
 * 先拿到它首屏的字形就齐了；本页独有的字与楷体、等宽量小，照常随样式表加载。
 * 字体文件名带内容散列，渲染 HTML 时还不知道，所以在字体管线跑完后补进去。
 */
export function withFontPreload(html: string, styleHref: string, fontHref: string) {
	const anchor = html.indexOf(`href="${styleHref}"`);
	const start = html.lastIndexOf('<link', anchor);
	if (anchor < 0 || start < 0) throw new Error(`页面里找不到字体样式表 ${styleHref}`);
	const tag = `<link rel="preload" href="${fontHref}" as="font" type="font/woff2" crossorigin>`;
	return html.slice(0, start) + tag + html.slice(start);
}
