import type { PostForm } from '@bakablog/contract';

/** 文章表单各字段在界面上的叫法；冲突、备份、历史版本都按这份说。 */
export const fieldNames = {
	commentsEnabled: '开放留言',
	slug: '地址',
	title: '标题',
	summary: '摘要',
	channel: '栏目',
	tags: '标签',
	series: '系列',
	cover: '封面',
	body: '正文',
	pinned: '置顶',
	canonicalUrl: '规范链接',
} satisfies Record<keyof PostForm, string>;

export const fieldLabels = (fields: readonly (keyof PostForm)[]) =>
	fields.map((key) => fieldNames[key]);

/** 本地时间输入框要的写法：YYYY-MM-DDTHH:mm。 */
export function localInput(date: Date) {
	const pad = (value: number) => String(value).padStart(2, '0');
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
