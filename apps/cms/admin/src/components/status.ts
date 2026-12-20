import type { PostStatus } from '@bakablog/contract';

/** 发布状态在界面上的叫法，全界面只用这一份。 */
export const statusLabel: Record<PostStatus, string> = {
	draft: '草稿',
	scheduled: '定时',
	published: '已发布',
};

/** 状态徽标的样子：已发布墨底，定时赭黄描边，草稿墨线描边。 */
export const statusBadge: Record<PostStatus, { tone: 'neutral' | 'warn'; solid: boolean }> = {
	draft: { tone: 'neutral', solid: false },
	scheduled: { tone: 'warn', solid: false },
	published: { tone: 'neutral', solid: true },
};
