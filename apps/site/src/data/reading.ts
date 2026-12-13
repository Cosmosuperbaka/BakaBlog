/** 阅读时长与字数，全站只在这里写：卡片只写时长，文章页题头连字数一起写。都以数据层的字数统计为准。 */
export interface Counted {
	words: number;
	readingMinutes: number;
}

const count = new Intl.NumberFormat('zh-CN');

export function readingLabel(post: Counted, withWords = false) {
	const minutes = `约 ${post.readingMinutes} 分钟`;
	return withWords ? `${count.format(post.words)} 字 · ${minutes}` : minutes;
}
