import type { ActivityAction, DeployRecord } from '@bakablog/contract';

/** 操作记录里每种动作的说法，读起来是「谁 做了什么 对象」。概览与操作记录页共用。 */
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
	'note.create': '新建了短记',
	'note.update': '修改了短记',
	'note.publish': '发布了短记',
	'note.unpublish': '撤回了短记',
	'note.delete': '删除了短记',
	'album.create': '新建了相册',
	'album.update': '修改了相册',
	'album.publish': '发布了相册',
	'album.unpublish': '撤回了相册',
	'album.delete': '删除了相册',
	'project.create': '新建了作品',
	'project.update': '修改了作品',
	'project.delete': '删除了作品',
	'friend.create': '添加了友链',
	'friend.update': '修改了友链',
	'friend.delete': '删除了友链',
	'page.create': '新建了页面',
	'page.update': '修改了页面',
	'page.delete': '删除了页面',
	'media.upload': '上传了媒体',
	'media.delete': '删除了媒体',
	'tag.rename': '改了标签名',
	'settings.update': '修改了设置',
	'guide.update': '修改了写作约定',
	'token.create': '新建了令牌',
	'token.delete': '删除了令牌',
	'deploy.trigger': '触发了部署',
	'backup.download': '下载了备份',
};

/** 动作的轻重：删除、失败用朱砂，发布用石绿，其余淡墨。 */
export function actionTone(action: ActivityAction): 'danger' | 'ok' | 'neutral' {
	if (/delete|purge|failed/.test(action)) return 'danger';
	if (/publish$/.test(action) && !action.endsWith('unpublish')) return 'ok';
	return 'neutral';
}

export const deployTrigger: Record<DeployRecord['trigger'], string> = {
	manual: '手动',
	publish: '内容变化',
	schedule: '定时发布',
};
