/**
 * 正文里对站内媒体的引用。
 * 媒体的删除保护、「未使用」筛选与导出快照都靠它判断一张图是否还在用，
 * 所以宁可多认，不可漏认：凡是出现 `/media/<id>/<文件名>` 的地方都算，
 * 包括行内图片与链接、引用式定义（`[名字]:/media/…`）、HTML 属性和代码块里的路径。
 * 站外地址里碰巧带 `/media/` 的不算。
 */
const MEDIA_PATH =
	/(?<![A-Za-z0-9_.%/~-])(?<!(?<!\])[:])\/media\/([A-Za-z0-9_-]+)\/[^\s<>"')\]]+/gu;

/** 路径里可能用到、又有具名字符引用的 ASCII 符号。字母、数字与连字符没有具名引用。 */
const NAMED: Record<string, string> = { sol: '/', lowbar: '_', UnderBar: '_', period: '.' };

/**
 * Markdown 允许把地址里的字符写成字符引用（`&#47;`、`&#x2F;`、`&sol;`）或反斜杠转义（`\/`），
 * 渲染出来仍是同一个地址。匹配之前先还原，否则这样写的图片会漏掉保护。
 */
function plainAddresses(markdown: string): string {
	return markdown
		.replace(/&#(\d{1,7});|&#[xX]([0-9a-fA-F]{1,6});|&([A-Za-z]+);/g, (raw, dec, hex, name) => {
			if (name !== undefined) return NAMED[name] ?? raw;
			const code = dec !== undefined ? Number(dec) : Number.parseInt(hex, 16);
			return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : raw;
		})
		.replace(/\\(?=[!-/:-@[-`{-~])/g, '');
}

/** 正文引用到的媒体 ID，按出现顺序，不去重。 */
export function referencedMediaIds(markdown: string): string[] {
	return Array.from(plainAddresses(markdown).matchAll(MEDIA_PATH), (match) => match[1] as string);
}
