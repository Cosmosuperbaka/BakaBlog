import type { PostStatus } from '@bakablog/contract';

/**
 * 发布状态在界面上的叫法与徽标颜色，全界面只用这一份。
 * 短记、相册的状态是它的子集（没有定时）。
 */
export const statusLabel: Record<PostStatus, string> = {
	draft: '草稿',
	scheduled: '定时',
	published: '已发布',
};

export const statusTone: Record<PostStatus, 'neutral' | 'warn' | 'ok'> = {
	draft: 'neutral',
	scheduled: 'warn',
	published: 'ok',
};
