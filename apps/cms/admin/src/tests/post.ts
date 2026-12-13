import type { Post } from '@bakablog/contract';

export const time = '2026-01-01T00:00:00Z';
export const original: Post = {
	id: 'post',
	version: 1,
	title: '标题',
	slug: 'first',
	channel: 'life',
	body: '原文',
	tags: [],
	series: null,
	cover: null,
	summary: '',
	pinned: false,
	canonicalUrl: null,
	commentsEnabled: true,
	status: 'draft',
	scheduledAt: null,
	scheduledBy: null,
	publishedAt: null,
	contentUpdatedAt: time,
	previousSlugs: [],
	deletedAt: null,
	createdAt: time,
	updatedAt: time,
};

export const published: Post = { ...original, version: 4, status: 'published', publishedAt: time };
