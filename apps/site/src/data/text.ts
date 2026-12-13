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
