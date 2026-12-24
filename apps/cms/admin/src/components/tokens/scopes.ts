import type { TokenScope } from '@bakablog/contract';

/** 令牌权限范围的中文名与一句说明；顺序即新建对话框里的排列。 */
export const scopeInfo: Record<TokenScope, { label: string; hint: string }> = {
	'content:read': {
		label: '读取内容',
		hint: '读文章、关于页、友链、图片、标签、写作约定与访问统计。',
	},
	'content:write': {
		label: '写草稿',
		hint: '新建与修改草稿，不能发布。要配图的话，连「上传媒体」一起选。',
	},
	'content:publish': {
		label: '发布内容',
		hint: '发布、撤回、定时，修改已发布的内容，以及关于页与友链。',
	},
	'media:write': { label: '上传媒体', hint: '只上传图片，不能改动文章。' },
	'comments:read': { label: '读取留言', hint: '查看留言列表，不能审核。' },
	'comments:write': { label: '审核留言', hint: '批准、标为垃圾、以站主身份回复。' },
	'site:build': { label: '构建前台', hint: '给构建前台用：只取得到已公开的内容，读不到草稿。' },
	'site:deploy': { label: '触发部署', hint: '读取部署记录并手动触发部署。' },
};

export const scopeOrder = Object.keys(scopeInfo) as TokenScope[];

/** 本地时间的 datetime-local 取值：从现在起过 days 天；days 为 0 表示不限。 */
export function expiryAfter(days: number, now = new Date()) {
	if (days <= 0) return '';
	const date = new Date(now.getTime() + days * 86400000);
	const pad = (value: number) => String(value).padStart(2, '0');
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
