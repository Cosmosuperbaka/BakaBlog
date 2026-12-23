import type { ActivityGroup } from '@bakablog/contract';

export const activityGroups: { value: ActivityGroup | undefined; label: string }[] = [
	{ value: undefined, label: '全部' },
	{ value: 'content', label: '内容' },
	{ value: 'comment', label: '留言' },
	{ value: 'media', label: '媒体' },
	{ value: 'settings', label: '设置' },
	{ value: 'deploy', label: '部署备份' },
	{ value: 'auth', label: '登录' },
];
