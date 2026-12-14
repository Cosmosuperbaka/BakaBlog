import { plainText, textUnits } from './text.ts';

/*
 * 短册的长短在构建时按字数估好：竖排的字在浏览器里量不出自然宽度。
 * 短册有三档长，每档最多写四行（竖排的四列）；三档都写不下的，只露开头，末尾渐隐，另给一个「展开」。
 * 一行能写几个字按手机上的笺长与字号算（比桌面少），这样同一档在两处都放得下。数字和 notes.astro 里的尺寸对应。
 */
const perColumn = [12, 15, 19] as const;
const maxColumns = 4;

export interface SlipLayout {
	/** 0 到 2，越大短册越长。 */
	length: 0 | 1 | 2;
	/** 三档都写不下：只露开头，另给展开。 */
	long: boolean;
}

export function slipLayout(html: string): SlipLayout {
	// 每段另起一行：按段估列数，段尾没写满的那一列也算一整列。
	const paragraphs = html
		.split(/<\/(?:p|li|h\d|pre|blockquote)>/iu)
		.map((part) => textUnits(plainText(part)))
		.filter((units) => units > 0);
	for (const length of [0, 1, 2] as const) {
		const columns = paragraphs.reduce(
			(sum, units) => sum + Math.ceil(units / perColumn[length]),
			0,
		);
		if (columns <= maxColumns) return { length, long: false };
	}
	return { length: 2, long: true };
}
