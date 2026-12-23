/**
 * 网址的认法。渲染、编辑器写回与字数统计共用，三处必须一致。
 *
 * 裸网址的规则来自 GFM：从 `http(s)://` 或 `www.` 起，到空白或 `<` 为止，末尾的标点与多出来的
 * 右括号不算。GFM 会把紧跟着的中文也吞进网址，这里遇到中日韩的文字与标点就停；网址里本来就有
 * 汉字的，写成 `<网址>`。
 */

/** 中日韩的文字与标点。网址里几乎不会出现，出现了就是句子接着往下写。 */
const cjk = String.raw`\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u3000-\u303f\uff00-\uffef‘’“”…—`;
const opening = /https?:\/\/|www(?=\.[\s\S])/iy;
const mail = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+(?<=[a-z])/iy;
const candidates = /(?<![\w.+/-])[\w.+-]+@[\w-]+(?:\.[\w-]+)+(?<=[a-z])|https?:\/\/|www(?=\.)/gi;
// 右方括号后面接着 `(` 或 `[` 时，它是在给一个链接收尾。
const stop = new RegExp(String.raw`\](?=[([])|[\s<${cjk}]`, 'gu');
// 末尾那一段是代理对的后一半：表情与生僻字。
const apart = new RegExp(String.raw`^[\s(*_~[\]"'${cjk}\udc00-\udfff]?$`, 'u');
const domain = /(?:[^\s\p{P}\p{S}]|[-._])+/uy;

/** 前一个字符允不允许裸网址从这里开始。没有协议的 `www` 更容易误认，要求与前面的词分得开。 */
export function canStart(before: string, www: boolean) {
	return www ? apart.test(before) : !/^[a-z]$/i.test(before);
}

/** 去掉末尾属于句子的标点。右括号只在多出来时去掉，`&amp;` 这样的字符引用整个去掉。 */
function trim(text: string, from: number, to: number) {
	let opened = 0;
	let closed = 0;
	for (let i = from; i < to; i++) {
		if (text[i] === '(') opened++;
		else if (text[i] === ')') closed++;
	}
	let end = to;
	while (end > from) {
		const last = text[end - 1] as string;
		if (last === ')') {
			if (closed <= opened) break;
			closed--;
			end--;
		} else if (last === ';') {
			let at = end - 2;
			while (at > from && /[a-z]/i.test(text[at] as string)) at--;
			end = text[at] === '&' && at < end - 2 ? at : end - 1;
		} else if (/[!"'*,.:?\]_~]/.test(last)) end--;
		else break;
	}
	return end;
}

/**
 * 从 from 起的裸网址到哪里为止，不是网址时给 -1。遮罩里的网址还要在闭合的 `||` 前停下。
 * 前一个字符合不合适由调用方用 canStart 判断。
 */
export function addressEnd(text: string, from: number, spoiler = false) {
	opening.lastIndex = from;
	const head = opening.exec(text)?.[0];
	if (!head) return -1;
	const www = !head.includes(':');
	if (www) {
		mail.lastIndex = from;
		if (mail.test(text)) return -1;
	}
	// `www` 本身就是域名的第一段。
	const start = www ? from : from + head.length;
	stop.lastIndex = start;
	let end = stop.exec(text)?.index ?? text.length;
	if (spoiler) {
		const bars = text.slice(start, end).indexOf('||');
		if (bars !== -1) end = start + bars;
	}
	end = trim(text, start, end);
	domain.lastIndex = start;
	const host = domain.exec(text.slice(0, end))?.[0];
	if (!host || /^[\p{P}\p{S}]/u.test(host)) return -1;
	// GFM 不认最后两段里有下划线的域名。
	return host
		.split('.')
		.slice(-2)
		.some((label) => label.includes('_'))
		? -1
		: end;
}

export interface Address {
	start: number;
	end: number;
	href: string;
}

/** 一段文字里会自动成为链接的裸网址与邮箱，按出现顺序。 */
export function bareAddresses(text: string): Address[] {
	const found: Address[] = [];
	let last = 0;
	for (const { 0: match, index: start } of text.matchAll(candidates)) {
		if (start < last) continue;
		const email = match.includes('@');
		if (!email && !canStart(text[start - 1] ?? '', !match.includes(':'))) continue;
		const end = email ? start + match.length : addressEnd(text, start);
		if (end === -1) continue;
		const value = text.slice(start, end);
		const href = email
			? `mailto:${value}`
			: /^w/i.test(value)
				? `http://${value}`
				: value.replace(/^https?/i, (scheme) => scheme.toLowerCase());
		found.push({ start, end, href });
		last = end;
	}
	return found;
}

/** 能不能用作链接或图片的地址；能用时给出解析好的网址，站内地址按示例域名补全。 */
export function webUrl(value: unknown, mail = false) {
	if (
		typeof value !== 'string' ||
		!value.trim() ||
		/\p{Cc}/u.test(value) ||
		/^https?:(?!\/\/)/i.test(value.trim())
	)
		return;
	try {
		const url = new URL(value, 'https://example.com/');
		if (
			url.protocol === 'https:' ||
			url.protocol === 'http:' ||
			(mail && url.protocol === 'mailto:')
		)
			return url;
	} catch {}
}
