const entities: Record<string, string> = {
	amp: '&',
	lt: '<',
	gt: '>',
	quot: '"',
	'#39': "'",
	nbsp: ' ',
};

/** 渲染好的正文 HTML 取成一段纯文本，超过 max 个字时截断并补省略号。给短记横带这类摘引用。 */
export function plainText(html: string, max = Infinity) {
	const text = html
		.replace(/<(?:br|\/p|\/li|\/h\d)\s*\/?>/giu, ' ')
		.replace(/<[^>]*>/gu, '')
		.replace(/&(amp|lt|gt|quot|#39|nbsp);/gu, (_, name: string) => entities[name] ?? '')
		.replace(/\s+/gu, ' ')
		.trim();
	const chars = [...text];
	return chars.length > max ? `${chars.slice(0, max).join('').trimEnd()}…` : text;
}

/**
 * 一段字排出来大约占几个汉字长：汉字与全角标点算一个，西文字母、数字与半角符号算半个多一点。
 * 竖排的名字、短册在构建时按它挑字号与尺寸，浏览器里量不到也能先排得差不多。
 */
export function textUnits(text: string) {
	let units = 0;
	for (const char of text) units += (char.codePointAt(0) ?? 0) < 0x2e80 ? 0.55 : 1;
	return units;
}
