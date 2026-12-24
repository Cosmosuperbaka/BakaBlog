import type { Post, SiteSettings } from '@bakablog/contract';

export const time = '2026-01-01T00:00:00Z';
export const original: Post = {
	id: 'post',
	version: 1,
	title: '标题',
	slug: 'first',
	category: '生活',
	body: '原文',
	tags: [],
	cover: null,
	summary: '',
	canonicalUrl: null,
	commentsEnabled: true,
	origin: 'manual',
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

export const site: SiteSettings = {
	version: 1,
	commentsEnabled: true,
	guestbookEnabled: true,
	friendApplyEnabled: true,
	categories: ['生活', '技术'],
	title: '博客',
	subtitle: '',
	description: '',
	timezone: 'Asia/Shanghai',
	author: { name: '站主', bio: '', avatar: null, links: [] },
	footer: { icp: '', police: '', since: null, note: '' },
	license: 'cc-by-nc-sa',
	analytics: true,
	verification: { google: '', bing: '', baidu: '' },
};
