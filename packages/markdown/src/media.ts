/**
 * 正文里对站内媒体的引用。
 * 媒体的删除保护、「未使用」筛选与导出快照都靠它判断一张图是否还在用，
 * 所以宁可多认，不可漏认：凡是出现 `/media/<id>/<文件名>` 的地方都算，
 * 包括行内图片与链接、引用式定义（`[名字]:/media/…`）、HTML 属性和代码块里的路径。
 * 站外地址里碰巧带 `/media/` 的不算。
 */
const MEDIA_PATH =
	/(?<![A-Za-z0-9_.%/~-])(?<!(?<!\])[:])\/media\/([A-Za-z0-9_-]+)\/[^\s<>"')\]]+/gu;

/** 正文引用到的媒体 ID，按出现顺序，不去重。 */
export function referencedMediaIds(markdown: string): string[] {
	return Array.from(markdown.matchAll(MEDIA_PATH), (match) => match[1] as string);
}
