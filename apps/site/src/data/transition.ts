/**
 * 跨文档 View Transitions 的共享元素名，全站只在这里生成。
 * 首页卡片与文章页题头用同一套，浏览器才会把花与标题从卡片移到题头；站名在题签与首屏之间接续。
 * 文章 ID 可能含非 ASCII 字符，转成十六进制再用，免得写出非法的标识符。
 */
export const siteNameTransition = 'ui-site-name';

export function transitionNames(id: string) {
	const safe = Buffer.from(id).toString('hex');
	return { title: `ui-post-title-${safe}`, flower: `ui-post-flower-${safe}` };
}
