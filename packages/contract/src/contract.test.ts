import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import {
	activityListQuerySchema,
	buildPath,
	cmsUrl,
	commentBatchStatusSchema,
	contentPreconditionSchema,
	exportSnapshotSchema,
	friendApplicationSchema,
	friendApplyEnvelopeSchema,
	friendApplySchema,
	friendInputSchema,
	friendSchema,
	limits,
	mcpTools,
	postCreateSchema,
	postPatchSchema,
	postScheduleSchema,
	postUpdateSchema,
	routes,
	siteSettingsSchema,
	siteSettingsUpdateSchema,
	slugSchema,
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
	const minimal = { title: '标题', body: '正文', category: '生活' };

	it('标签去除首尾空白后按首次出现的顺序去重，仍限制原始个数', () => {
		const tags = ['海', '出门', ' 海 ', '海'];
		const schema = postCreateSchema.shape.tags;
		expect(schema.parse(tags)).toEqual(['海', '出门']);
		expect(schema.safeParse(Array(13).fill('海')).success).toBe(false);
	});

	it('操作记录关键词上限与搜索框共用，刚好到上限可查', () => {
		const q = '海'.repeat(limits.search);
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
			[postScheduleSchema, { at: '2027-01-01T08:00:00+08:00' }],
			[contentPreconditionSchema, {}],
		] as const) {
			expect(schema.safeParse({ ...input, expectedVersion: 1 }).success).toBe(true);
			for (const expectedVersion of [undefined, 0, -1, 1.5, '1'])
				expect(schema.safeParse({ ...input, expectedVersion }).success).toBe(false);
		}
		expect(postUpdateSchema.safeParse({ expectedVersion: 1, version: 2 }).success).toBe(false);
	});

	it('来源由服务端认定，输入里不能带', () => {
		expect(postCreateSchema.safeParse({ ...minimal, origin: 'manual' }).success).toBe(false);
	});

	it.each(['', '  ', '字'.repeat(13)])('拒绝不合长度的分类 %j', (category) => {
		expect(postCreateSchema.safeParse({ ...minimal, category }).success).toBe(false);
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

	it.each([
		['https://cms.example.com', 'https://cms.example.com'],
		['https://www.example.com/cms/', 'https://www.example.com/cms'],
		['http://localhost:3000/a/b-c', 'http://localhost:3000/a/b-c'],
		['cms.example.com', null],
		['ftp://example.com', null],
		['https://name:pass@example.com', null],
		['https://example.com/cms?a=1', null],
		['https://example.com/cms#a', null],
		// 路由和页面里都直接拼这段路径，带特殊写法的不收。
		['https://example.com/:id', null],
		['https://example.com/*', null],
		['https://example.com/a//b', null],
		['https://example.com/后台', null],
	])('CMS 的地址 %j 统一成 %j', (value, result) => {
		expect(cmsUrl(value)).toBe(result);
	});
});

describe('友链申请', () => {
	const input = { name: '某个博客', url: 'https://example.com', description: '写点东西' };

	it('头像与邮箱可以不填，也可以给 null', () => {
		expect(friendApplySchema.safeParse(input).success).toBe(true);
		expect(friendApplySchema.safeParse({ ...input, avatarUrl: null, email: null }).success).toBe(
			true,
		);
	});

	it.each([
		['url', ''],
		['url', 'ftp://example.com'],
		['url', 'https://name:pwd@example.com'],
		['avatarUrl', 'javascript:void(0)'],
		['email', '不是邮箱'],
		['name', '\u200b'],
		['name', '字'.repeat(41)],
		['description', ''],
		['description', '第一行\n第二行'],
		['subject', '广告'],
		['sort', 1],
	])('拒绝 %s 为 %j', (key, value) => {
		expect(friendApplySchema.safeParse({ ...input, [key]: value }).success).toBe(false);
	});

	it('没填网址时提示去填，不说超长', () => {
		const issue = friendApplySchema.safeParse({ ...input, url: '' }).error?.issues[0];
		expect(issue?.message).toBe('请填写网址');
	});

	it('外壳放过填了蜜罐的投稿，仍拒绝未知字段', () => {
		expect(friendApplyEnvelopeSchema.safeParse({ ...input, subject: '广告' }).success).toBe(true);
		expect(friendApplyEnvelopeSchema.safeParse({ ...input, extra: 1 }).success).toBe(false);
	});

	it('申请只给登录会话看，邮箱不进快照', () => {
		for (const name of [
			'friendApplicationList',
			'friendApplicationApprove',
			'friendApplicationReject',
		] as const)
			expect(routes[name].access).toBe('session');
		expect(Object.keys(friendApplicationSchema.shape)).toContain('email');
		expect(Object.keys(exportSnapshotSchema.shape.friends.element.shape)).not.toContain('email');
	});
});

describe('站点设置', () => {
	const settings = {
		version: 1,
		commentsEnabled: true,
		guestbookEnabled: true,
		friendApplyEnabled: true,
		categories: ['技术', '生活'],
		title: 'BakaBlog',
		subtitle: '',
		description: '',
		timezone: 'Asia/Shanghai',
		author: { name: '庭主', bio: '', avatar: null, links: [] },
		footer: { icp: '', police: '', since: null, note: '' },
		license: 'cc-by-nc-sa',
		analytics: true,
		verification: { google: '', bing: '', baidu: '' },
	};

	it('接受完整的设置', () => {
		expect(siteSettingsSchema.safeParse(settings).success).toBe(true);
	});

	it('分类不能为空，也不能重名', () => {
		for (const categories of [[], ['技术', ' 技术 ']])
			expect(siteSettingsSchema.safeParse({ ...settings, categories }).success).toBe(false);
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
		const names = ['aboutUpdate', 'friendCreate', 'friendUpdate'] as const;
		expect(names.map((name) => routes[name].access)).toEqual(names.map(() => 'content:publish'));
	});
});

describe('MCP 工具', () => {
	it('工具清单不提供永久删除', () => {
		expect(Object.keys(mcpTools).filter((name) => /delete|purge|trash/.test(name))).toEqual([]);
	});
});

it('表单提示沿用字段限制', () => {
	const title = siteSettingsSchema.pick({ title: true });
	expect(title.safeParse({ title: '  ' }).error?.issues[0]?.message).toBe('请填写标题');
	const friend = friendInputSchema.pick({ name: true });
	expect(friend.safeParse({ name: '字'.repeat(40) }).success).toBe(true);
	expect(friend.safeParse({ name: '字'.repeat(41) }).error?.issues[0]?.message).toBe(
		'最多 40 个字',
	);
});

it('读者会点开的网址只收网页地址，已经存下的照样读得出来', () => {
	const friend = {
		name: '友',
		url: 'https://example.com',
		avatarUrl: null,
		description: '',
		sort: 0,
	};
	const accepted = {
		友链: (url: string) => friendInputSchema.safeParse({ ...friend, url }),
		友链头像: (avatarUrl: string) => friendInputSchema.safeParse({ ...friend, avatarUrl }),
		规范链接: (canonicalUrl: string) => postPatchSchema.safeParse({ canonicalUrl }),
		新文章的规范链接: (canonicalUrl: string) =>
			postCreateSchema.safeParse({ title: '标题', body: '', category: '生活', canonicalUrl }),
		作者链接: (url: string) =>
			siteSettingsUpdateSchema.shape.author.safeParse({
				name: '博主',
				bio: '',
				avatar: null,
				links: [{ label: '链接', url }],
			}),
	};
	for (const [name, check] of Object.entries(accepted)) {
		for (const url of ['https://example.com/a?b=1', 'http://example.com'])
			expect(check(url).success, `${name} ${url}`).toBe(true);
		for (const url of [
			'javascript:alert(1)',
			'JavaScript:alert(1)',
			'data:text/html,1',
			'ftp://a.b',
			// 少了两道斜线的，浏览器当成站内的相对地址。
			'https:example.com',
		])
			expect(check(url).success, `${name} ${url}`).toBe(false);
		expect(check('mailto:me@example.com').success, name).toBe(name === '作者链接');
	}
	const stored = { ...friend, id: 'a', version: 1, url: 'ftp://example.com' };
	expect(friendSchema.safeParse(stored).success).toBe(true);

	const hint = (check: (url: string) => z.ZodSafeParseResult<unknown>, url: string) =>
		check(url).error?.issues[0]?.message;
	expect(
		['', 'example.com', 'ftp://a.b', 'https://a b'].map((v) => hint(accepted.友链, v)),
	).toEqual([
		'请填写网址',
		'网址要以 http:// 或 https:// 开头',
		'网址要以 http:// 或 https:// 开头',
		'网址格式不对，例如 https://example.com',
	]);
	expect(['', 'me@example.com', 'ftp://a.b'].map((v) => hint(accepted.作者链接, v))).toEqual([
		'请填写网址',
		'网址要以 https:// 开头，邮箱要以 mailto: 开头',
		'网址要以 https:// 开头，邮箱要以 mailto: 开头',
	]);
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
});
