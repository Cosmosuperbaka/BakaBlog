import { webUrl } from '@bakablog/markdown/address';
import { imageUrl } from '../lib/base.ts';

/** 链接地址的补全、校验与打开：链接框、粘贴、编辑面与预览都用这一份。 */

const email = /^[\w.+-]+@[a-z\d-]+(?:\.[a-z\d-]+)+$/i;
const domain = /^(?:[\p{L}\p{N}_-]+\.)+\p{L}{2,}(?::\d+)?(?:[/?#]|$)/u;

/** 省掉协议的网址补上 https，邮箱补上 mailto；站内路径与锚点照原样。 */
export function completeLink(value: string) {
	const url = value.trim();
	if (email.test(url)) return `mailto:${url}`;
	return domain.test(url) ? `https://${url}` : url;
}

/** 地址不能用时说明原因，能用时给 null。 */
export function linkProblem(url: string) {
	if (!url) return '还没有填地址。';
	// 相对地址会随文章所在的路径变，读者点开多半是错的。
	if (!/^(?:[a-z][a-z\d+.-]*:|[/#])/i.test(url)) return '网址从 https:// 写起，站内页面从 / 写起。';
	return webUrl(url, true) ? null : '这个地址打不开，能用的是网址、站内路径和邮箱。';
}

/** 在新标签里打开时用的网址。站内页面在前台；页内锚点、邮箱，或还不知道前台在哪时没有。 */
export function linkTarget(url: string, readerOrigin: string | null) {
	// 媒体后台自己就有，还没构建到前台的也看得到。
	if (url.startsWith('/media/')) return imageUrl(url);
	if (/^\/(?![/\\])/.test(url)) return readerOrigin && readerOrigin + url;
	return /^(?:https?:|\/\/)/i.test(url) ? (webUrl(url)?.href ?? null) : null;
}

/** 整段文字就是一个写全的网址或邮箱链接。 */
function address(text: string) {
	const url = text.trim();
	return /^(?:https?:\/\/|mailto:)[^\s<>]+$/i.test(url) && webUrl(url, true) ? url : null;
}

/** 选中一段文字再粘贴网址，就把网址加成这段文字的链接。不该加时给 null；选中的本身是网址，照常替换。 */
export function linkFromPaste(selected: string, pasted: string) {
	return selected.trim() && !selected.includes('\n') && !address(selected) ? address(pasted) : null;
}
