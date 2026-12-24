import { z } from 'zod';
import type { ActivityAction } from './entities.ts';

export const activityGroupSchema = z.enum([
	'content',
	'comment',
	'media',
	'settings',
	'deploy',
	'auth',
]);
export type ActivityGroup = z.infer<typeof activityGroupSchema>;

const byPrefix: Record<string, ActivityGroup> = {
	post: 'content',
	friend: 'content',
	about: 'content',
	comment: 'comment',
	media: 'media',
	settings: 'settings',
	guide: 'settings',
	token: 'settings',
	deploy: 'deploy',
	backup: 'deploy',
	auth: 'auth',
	visits: 'content',
};

export function activityGroup(action: ActivityAction) {
	return byPrefix[action.split('.')[0] ?? ''] ?? 'content';
}

/** 操作记录里每种动作的说法，读起来是「谁 做了什么 对象」。操作记录页用。 */
export const actionLabel: Record<ActivityAction, string> = {
	'comment.moderate': '审核了留言',
	'comment.delete': '删除了留言',
	'comment.reply': '回复了留言',
	'auth.login': '登录了后台',
	'auth.login_failed': '登录失败',
	'post.create': '新建了文章',
	'post.update': '修改了文章',
	'post.publish': '发布了文章',
	'post.unpublish': '撤回了文章',
	'post.schedule': '定时发布文章',
	'post.trash': '把文章移到回收站',
	'post.restore': '从回收站恢复了文章',
	'post.purge': '永久删除了文章',
	'post.revision_restore': '恢复了文章的历史版本',
	'friend.create': '添加了友链',
	'friend.update': '修改了友链',
	'friend.delete': '删除了友链',
	'friend.approve': '通过了友链申请',
	'friend.reject': '拒绝了友链申请',
	'about.update': '修改了关于页',
	'media.upload': '上传了媒体',
	'media.delete': '删除了媒体',
	'settings.update': '修改了设置',
	'guide.update': '修改了写作约定',
	'token.create': '新建了令牌',
	'token.delete': '删除了令牌',
	'deploy.trigger': '触发了部署',
	'backup.download': '下载了备份',
	'visits.clear': '删除了访问记录',
};
