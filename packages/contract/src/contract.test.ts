import { describe, expect, it } from 'vitest';
import {
	activityListQuerySchema,
	activityQueryMaxLength,
	buildPath,
	commentBatchStatusSchema,
	contentPreconditionSchema,
	friendInputSchema,
	mcpTools,
	pageSlugSchema,
	postCreateSchema,
	postScheduleSchema,
	postUpdateSchema,
	projectInputSchema,
	routes,
	siteSettingsSchema,
	slugSchema,
	tagDeleteRequestSchema,
} from './index.ts';

describe('slug', () => {
	it.each(['hello-world', 'rust-2026', 'a'])('接受 %s', (slug) => {
		expect(slugSchema.safeParse(slug).success).toBe(true);
	});

	it.each(['Hello', '你好', '-a', 'a-', 'a--b', 'a b', ''])('拒绝 %j', (slug) => {
		expect(slugSchema.safeParse(slug).success).toBe(false);
	});
});

describe('文章输入', () => {
	const minimal = { title: '标题', body: '正文', channel: 'life' };

	it('文章与作品标签去除首尾空白后按首次出现的顺序去重，仍限制原始个数', () => {
		const tags = ['海', '出门', ' 海 ', '海'];
		for (const [schema, limit] of [
			[postCreateSchema.shape.tags, 12],
			[projectInputSchema.shape.tags, 6],
		] as const) {
			expect(schema.parse(tags)).toEqual(['海', '出门']);
			expect(schema.safeParse(Array(limit + 1).fill('海')).success).toBe(false);
		}
	});

	it('操作记录关键词上限与搜索框共用，刚好到上限可查', () => {
		expect(activityQueryMaxLength).toBe(80);
		const q = '海'.repeat(activityQueryMaxLength);
		expect(activityListQuerySchema.safeParse({ q }).success).toBe(true);
		expect(activityListQuerySchema.safeParse({ q: `${q}边` }).success).toBe(false);
	});

	it('只给必填字段即可新建', () => {
		expect(postCreateSchema.safeParse(minimal).success).toBe(true);
	});

	it('拒绝未知字段', () => {
		expect(postCreateSchema.safeParse({ ...minimal, status: 'published' }).success).toBe(false);
		expect(postUpdateSchema.safeParse({ expectedVersion: 1, publishedAt: null }).success).toBe(
			false,
		);
	});

	it('写入序号必须是正整数，不能改写实体序号', () => {
		for (const [schema, input] of [
			[postUpdateSchema, { body: '修改' }],
			[postScheduleSchema, { at: '2027-01-01T00:00:00Z' }],
			[contentPreconditionSchema, {}],
		] as const) {
			expect(schema.safeParse({ ...input, expectedVersion: 1 }).success).toBe(true);
			for (const expectedVersion of [undefined, 0, -1, 1.5, '1'])
				expect(schema.safeParse({ ...input, expectedVersion }).success).toBe(false);
		}
		expect(postUpdateSchema.safeParse({ expectedVersion: 1, version: 2 }).success).toBe(false);
	});

	it('拒绝契约外的栏目', () => {
		expect(postCreateSchema.safeParse({ ...minimal, channel: 'news' }).success).toBe(false);
	});
});

describe('路由', () => {
	it('替换并转义路径参数', () => {
		expect(buildPath('postGet', { id: 'a/b' })).toBe('/api/posts/a%2Fb');
	});

	it('缺参数时报错而不是产出带占位符的路径', () => {
		expect(() => buildPath('postGet')).toThrow();
	});

	it('方法加路径不重复', () => {
		const keys = Object.values(routes).map((r) => `${r.method} ${r.path}`);
		expect(new Set(keys).size).toBe(keys.length);
	});
});

describe('独立页面的地址', () => {
	it('接受普通 slug', () => {
		expect(pageSlugSchema.safeParse('about').success).toBe(true);
	});

	it.each(['posts', 'albums', 'guestbook', 'media'])('拒绝被固定页面占用的 %s', (slug) => {
		expect(pageSlugSchema.safeParse(slug).success).toBe(false);
	});
});

describe('站点设置', () => {
	const settings = {
		commentsEnabled: true,
		guestbookEnabled: true,
		title: '忘却之庭',
		subtitle: '',
		description: '',
		timezone: 'Asia/Shanghai',
		author: { name: '庭主', bio: '', avatar: null, links: [] },
		footer: { icp: '', police: '', since: null, note: '' },
		license: 'cc-by-nc-sa',
		analytics: null,
		verification: { google: '', bing: '', baidu: '' },
	};

	it('接受完整的设置', () => {
		expect(siteSettingsSchema.safeParse(settings).success).toBe(true);
	});

	it('拒绝不存在的时区', () => {
		expect(siteSettingsSchema.safeParse({ ...settings, timezone: 'Mars/Olympus' }).success).toBe(
			false,
		);
	});
});

describe('令牌的界线', () => {
	it('只有可恢复的文章删除允许令牌调用', () => {
		const deletes = Object.entries(routes).filter(([, def]) => def.method === 'DELETE');
		expect(deletes.filter(([, def]) => def.access !== 'session').map(([name]) => name)).toEqual([
			'postDelete',
		]);
		expect(routes.commentBatchDelete.access).toBe('session');
	});

	it('没有草稿状态的内容，写入都要发布权限', () => {
		const names = [
			'pageCreate',
			'pageUpdate',
			'projectCreate',
			'projectUpdate',
			'friendCreate',
			'friendUpdate',
			'tagRename',
		] as const;
		expect(names.map((name) => routes[name].access)).toEqual(names.map(() => 'content:publish'));
	});
});

describe('MCP 工具', () => {
	it('工具清单不提供永久删除', () => {
		expect(Object.keys(mcpTools).filter((name) => /delete|purge|trash/.test(name))).toEqual([]);
	});
});

it('表单提示沿用字段限制，友链仍接受其他协议的网址', () => {
	const title = siteSettingsSchema.pick({ title: true });
	expect(title.safeParse({ title: '  ' }).error?.issues[0]?.message).toBe('请填写标题');
	const friend = friendInputSchema.pick({ name: true, url: true });
	expect(friend.safeParse({ name: '字'.repeat(40), url: 'ftp://example.com' }).success).toBe(true);
});

it('筛选和批量操作严格校验', () => {
	expect(activityListQuerySchema.parse({ group: 'settings', q: ' 操作者 ' })).toEqual({
		group: 'settings',
		q: '操作者',
		limit: 20,
		offset: 0,
	});
	expect(activityListQuerySchema.safeParse({ group: 'all' }).success).toBe(false);
	expect(commentBatchStatusSchema.safeParse({ ids: ['a'], status: 'pending' }).success).toBe(true);
	for (const ids of [[], Array(101).fill('a')])
		expect(commentBatchStatusSchema.safeParse({ ids, status: 'spam' }).success).toBe(false);
	expect(commentBatchStatusSchema.safeParse({ ids: ['a'], status: 'spam', extra: 1 }).success).toBe(
		false,
	);
	expect(tagDeleteRequestSchema.safeParse({ tag: '  ' }).success).toBe(false);
	expect(routes.tagDelete.access).toBe('session');
});
