/**
 * 后台在域名下的哪段路径里，独占域名时是空的。服务端发入口页时写在 <html> 上；
 * 开发服务器不写，不带页面的测试里也没有，都当作独占域名。
 */
const base = globalThis.document?.documentElement.dataset.base ?? '';

/** 后台自己的页面与接口，换成浏览器里的完整路径。 */
export const at = (path: string) => base + path;

/** 图片在后台里的地址：媒体库的图在正文和接口里都写作 `/media/…`，不带后台所在的那一段；别处的照原样。 */
export const imageUrl = (src: string) => (src.startsWith('/media/') ? at(src) : src);
