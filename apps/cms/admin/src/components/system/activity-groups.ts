import type { ActivityAction } from '@bakablog/contract';

/** 操作记录按对象归成几类，供页面筛选。 */
export type ActivityGroup =
	| 'all'
	| 'content'
	| 'comment'
	| 'media'
	| 'settings'
	| 'deploy'
	| 'auth';

export const activityGroups: { value: ActivityGroup; label: string }[] = [
	{ value: 'all', label: '全部' },
	{ value: 'content', label: '内容' },
	{ value: 'comment', label: '留言' },
	{ value: 'media', label: '媒体' },
	{ value: 'settings', label: '设置' },
	{ value: 'deploy', label: '部署备份' },
	{ value: 'auth', label: '登录' },
];

const byPrefix: Record<string, Exclude<ActivityGroup, 'all'>> = {
	post: 'content',
	note: 'content',
	album: 'content',
	project: 'content',
	friend: 'content',
	page: 'content',
	tag: 'content',
	comment: 'comment',
	media: 'media',
	settings: 'settings',
	guide: 'settings',
	token: 'settings',
	deploy: 'deploy',
	backup: 'deploy',
	auth: 'auth',
};

export function activityGroup(action: ActivityAction) {
	return byPrefix[action.split('.')[0] ?? ''] ?? 'content';
}
