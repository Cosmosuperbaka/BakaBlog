import type { Channel, TokenScope } from '@bakablog/contract';

const dateTime = new Intl.DateTimeFormat('zh-CN', {
	year: 'numeric',
	month: '2-digit',
	day: '2-digit',
	hour: '2-digit',
	minute: '2-digit',
	hour12: false,
});
const dateOnly = new Intl.DateTimeFormat('zh-CN', {
	year: 'numeric',
	month: '2-digit',
	day: '2-digit',
});

export const formatDateTime = (iso: string) => dateTime.format(new Date(iso)).replaceAll('/', '-');
export const formatDate = (iso: string) => dateOnly.format(new Date(iso)).replaceAll('/', '-');

/** 「三分钟前」这样的相对时间，超过一周就写日期。 */
export function formatAgo(iso: string, now = Date.now()): string {
	const minutes = Math.round((now - new Date(iso).getTime()) / 60_000);
	if (minutes < 1) return '刚刚';
	if (minutes < 60) return `${minutes} 分钟前`;
	const hours = Math.round(minutes / 60);
	if (hours < 24) return `${hours} 小时前`;
	const days = Math.round(hours / 24);
	if (days <= 7) return `${days} 天前`;
	return formatDate(iso);
}

export function formatBytes(size: number): string {
	if (size < 1024) return `${size} B`;
	if (size < 1024 * 1024) return `${(size / 1024).toFixed(0)} KB`;
	return `${(size / 1024 / 1024).toFixed(1)} MB`;
}

export const channelNames: Record<Channel, string> = { life: '生活', tech: '技术' };

/** 每个权限范围对人的说法；具体能调用哪些 MCP 工具从契约清单里取。 */
export const scopeNotes: Record<TokenScope, { name: string; note: string }> = {
	'content:read': { name: '读取内容', note: '读文章、短记、标签和站点信息，包括草稿。' },
	'content:write': {
		name: '写入内容',
		note: '新建、修改、删除文章和短记。已发布的内容也能改和删。',
	},
	'comments:read': { name: '读取留言', note: '读取留言审核列表与待审核数量。' },
	'comments:write': { name: '审核留言', note: '批准、标记垃圾或以站主身份回复。' },
	'content:publish': { name: '发布与撤回', note: '把草稿发布到前台，或把已发布的内容撤回。' },
	'media:write': { name: '上传图片', note: '上传和删除媒体库里的图片。' },
	'site:deploy': { name: '触发部署', note: '查看部署记录，手动触发前台重建。' },
};
