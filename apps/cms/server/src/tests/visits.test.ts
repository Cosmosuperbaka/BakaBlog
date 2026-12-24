import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as c from '@bakablog/contract';
import { describe, expect, it } from 'vitest';
import { siteTime } from '../site-time.ts';
import { describeAgent, describeSource, isRobot, sourceKind } from '../visit-names.ts';
import { draft, type Fixture, failure, fixture, readerOrigin, success } from './fixture.ts';

const chrome =
	'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';
const iphone =
	'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
const minute = 60_000;
const hour = 60 * minute;
const day = 24 * hour;

/** 读者打开一页。不带后台的会话。 */
async function open(
	f: Fixture,
	input: Partial<c.VisitStart> = {},
	{ agent = chrome, ...options }: Parameters<Fixture['request']>[1] & { agent?: string } = {},
) {
	const id = input.id ?? randomUUID();
	const res = await f.request('visitStart', {
		auth: '',
		...options,
		data: { id, page: { kind: 'home' }, referrer: '', device: 'desktop', ...input },
		headers: { 'User-Agent': agent, ...options.headers },
	});
	// 记没记，页面那边看到的都一样。
	expect(res.status).toBe(204);
	expect(await res.text()).toBe('');
	return id;
}
async function progress(f: Fixture, id: string, seconds: number, depth: number) {
	const res = await f.request('visitProgress', {
		auth: '',
		params: { id },
		data: { seconds, depth },
	});
	expect(res.status).toBe(204);
}
const report = (f: Fixture, range: c.VisitRange = 'week') =>
	success(c.visitReportSchema, f.request('visitReport', { query: `?range=${range}` }));
const recorded = (f: Fixture) => Number(f.db.prepare('SELECT count(*) AS n FROM visits').get()?.n);
async function publish(f: Fixture, input: Partial<c.PostCreate> = {}) {
	const post = await success(
		c.postSchema,
		f.request('postCreate', { data: { ...draft, ...input } }),
		201,
	);
	return success(
		c.postSchema,
		f.request('postPublish', {
			params: { id: post.id },
			data: { expectedVersion: post.version },
		}),
	);
}

it('打开几次、几位访客、读了多久、从哪来，报表里各归各的', async () => {
	const f = await fixture();
	await f.login();
	const post = await publish(f, { title: '有人看的文章', slug: 'read' });
	const read = { kind: 'post', slug: 'read' } as const;
	const first = await open(f, { page: read, referrer: 'https://www.google.com/' });
	await progress(f, first, 40, 100);
	const second = await open(
		f,
		{ page: read, referrer: 'https://blog.example.net/links/', device: 'phone' },
		{ peer: '192.0.2.2', agent: iphone },
	);
	await progress(f, second, 21, 94);
	// 同一位访客接着点开首页与一个找不到的地址。
	await open(f, { referrer: `${readerOrigin}/posts/read/` });
	await open(f, {
		page: { kind: 'missing', path: '/旧地址/' },
		referrer: `${readerOrigin}/posts/read/`,
	});

	expect(await report(f)).toEqual({
		range: 'week',
		from: '2025-12-26',
		to: '2026-01-01',
		since: '2026-01-01',
		totals: { views: 4, visitors: 2, seconds: 31, finished: 0.5, inside: 2, missing: 1 },
		previous: null,
		series: [
			...['2025-12-26', '2025-12-27', '2025-12-28', '2025-12-29', '2025-12-30', '2025-12-31'].map(
				(at) => ({ at, views: 0, visitors: 0, posts: [] }),
			),
			{ at: '2026-01-01', views: 4, visitors: 2, posts: ['有人看的文章'] },
		],
		full: [],
		pages: [
			{
				page: 'post',
				title: '有人看的文章',
				postId: post.id,
				views: 2,
				visitors: 2,
				seconds: 31,
				finished: 0.5,
				sources: [
					{ name: '谷歌', views: 1 },
					{ name: 'blog.example.net', views: 1 },
				],
				inside: 0,
			},
			{
				page: 'home',
				title: '首页',
				postId: null,
				views: 1,
				visitors: 1,
				seconds: null,
				finished: null,
				sources: [],
				inside: 1,
			},
		],
		sources: [
			{ name: '谷歌', kind: 'search', views: 1, visitors: 1, links: [] },
			{
				name: 'blog.example.net',
				kind: 'site',
				views: 1,
				visitors: 1,
				links: [{ url: 'https://blog.example.net/links/', views: 1 }],
			},
		],
		devices: [
			{ name: '电脑', views: 3 },
			{ name: '手机', views: 1 },
		],
		browsers: [
			{ name: 'Chrome', views: 3 },
			{ name: 'Safari', views: 1 },
		],
		systems: [
			{ name: 'Windows', views: 3 },
			{ name: 'iOS', views: 1 },
		],
		missing: [
			{ path: '/旧地址/', views: 1, links: [{ url: `${readerOrigin}/posts/read/`, views: 1 }] },
		],
	} satisfies c.VisitReport);
});

describe('不该记的不记', () => {
	it.each<[string, Parameters<typeof open>[1], Parameters<typeof open>[2]]>([
		[
			'爬虫',
			{},
			{ agent: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' },
		],
		['没有浏览器标识的', {}, { agent: '' }],
		['预取', {}, { headers: { 'Sec-Purpose': 'prefetch' } }],
		['预渲染', {}, { headers: { 'Sec-Purpose': 'prefetch;prerender' } }],
		['不存在的文章', { page: { kind: 'post', slug: 'nowhere' } }, {}],
		['从没公开过的草稿', { page: { kind: 'post', slug: 'draft' } }, {}],
	])('%s', async (_, input, options) => {
		const f = await fixture();
		await f.login();
		await success(
			c.postSchema,
			f.request('postCreate', { data: { ...draft, slug: 'draft' } }),
			201,
		);
		await open(f, input, options);
		expect(recorded(f)).toBe(0);
		await open(f);
		expect(recorded(f)).toBe(1);
	});

	it('站主看自己的站不记，会话过期以后也认得出这个浏览器', async () => {
		const f = await fixture();
		const res = await f.request('login', { data: { password: '测试用密码' } });
		const cookies = res.headers.getSetCookie().map((item) => item.split(';')[0] ?? '');
		expect(cookies).toHaveLength(2);
		for (const auth of cookies) await open(f, {}, { auth });
		f.tick(30 * day);
		await open(f, {}, { auth: cookies.join('; ') });
		expect(recorded(f)).toBe(0);
		await open(f, {}, { auth: cookies.map((item) => `${item}x`).join('; ') });
		expect(recorded(f)).toBe(1);
	});

	it('设置里关掉以后，新打开的与正在读的都不记', async () => {
		const f = await fixture();
		await f.login();
		const id = await open(f);
		const site = await success(c.siteSettingsSchema, f.request('siteSettingsGet'));
		await success(
			c.siteSettingsSchema,
			f.request('siteSettingsUpdate', { data: { ...site, analytics: false } }),
		);
		await open(f);
		await progress(f, id, 60, 60);
		expect(recorded(f)).toBe(1);
		expect((await report(f)).totals).toMatchObject({ views: 1, seconds: null });
	});

	it('重复送到的只记一次，也不留下别的痕迹', async () => {
		const f = await fixture();
		const id = await open(f);
		await open(f, { id, page: { kind: 'missing', path: '/换一个地址' } });
		expect(recorded(f)).toBe(1);
		expect(f.db.prepare('SELECT page FROM visit_pages').all()).toEqual([{ page: 'home' }]);
	});

	it('同一来源十分钟最多一百次，别的来源不受影响，过了十分钟又能记', async () => {
		const f = await fixture();
		const start = f.deps.now().getTime();
		for (let i = 0; i < 100; i++) {
			// 换浏览器、在同一户的 IPv6 网段里换地址，都还是同一个来源。
			await open(f, {}, { agent: `${chrome} ${i}`, peer: `2001:db8::${i + 1}` });
			f.tick(1000);
		}
		await open(f, {}, { peer: '2001:db8::ffff' });
		expect(recorded(f)).toBe(100);
		await open(f, {}, { peer: '2001:db8:0:1::1' });
		expect(recorded(f)).toBe(101);
		// 最早那一次满十分钟，空出一个名额。
		f.tick(start + 10 * minute - f.deps.now().getTime() - 1);
		await open(f, {}, { peer: '2001:db8::ffff' });
		expect(recorded(f)).toBe(101);
		f.tick(1);
		await open(f, {}, { peer: '2001:db8::ffff' });
		await open(f, {}, { peer: '2001:db8::ffff' });
		expect(recorded(f)).toBe(102);
	});

	it('一个人要得到的一整段 IPv6 合起来十分钟最多三百次，别的段与 IPv4 不受影响', async () => {
		const f = await fixture();
		for (let i = 0; i < 302; i++) await open(f, {}, { peer: `2001:db8:0:${(i % 4) + 1}::1` });
		expect(recorded(f)).toBe(300);
		await open(f, {}, { peer: '2001:db8:1::1' });
		await open(f, {}, { peer: '192.0.2.9' });
		expect(recorded(f)).toBe(302);
		f.tick(10 * minute);
		await open(f, {}, { peer: '2001:db8:0:1::1' });
		expect(recorded(f)).toBe(303);
	});

	it('一天最多两万行，隔天重新算，报表里说明哪一天记满了', async () => {
		const f = await fixture();
		await f.login();
		await open(f);
		f.db.exec(`INSERT INTO visits(id,day,hour,at,visitor,page,referrer,client)
			WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<19998)
			SELECT 'fill-'||i,day,hour,at,i,page,referrer,client FROM visits,n`);
		await open(f);
		await open(f);
		expect(recorded(f)).toBe(20_000);
		f.tick(day);
		await open(f);
		expect(recorded(f)).toBe(20_001);
		expect((await report(f)).full).toEqual(['2026-01-01']);
	});

	it('外人写的字一天各自最多添五百条新的，多出来的不占地方也不挡着正常的访问', async () => {
		const f = await fixture();
		await f.login();
		const peer = (i: number) => ({ peer: `198.51.${i >> 8}.${i & 255}` });
		const link = (i: number) => `https://site-${i}.example.net/${'长'.repeat(40)}`;
		await open(f, { referrer: link(0) });
		for (let i = 0; i < 510; i++) {
			await open(f, { page: { kind: 'missing', path: `/${i}${'长'.repeat(200)}` } }, peer(i));
			await open(f, { referrer: link(i) }, peer(i));
		}
		const count = (table: string) =>
			Number(f.db.prepare(`SELECT count(*) AS n FROM ${table}`).get()?.n);
		// 首页一条，找不到的地址五百条；直接打开与其他网站之外，来路也是五百条。
		expect(count('visit_pages')).toBe(501);
		expect(count('visit_referrers')).toBe(501);
		// 找不到的地址不再添时那一次不记，来路不再添时照样记，只是不留网址。
		expect(recorded(f)).toBe(1 + 500 + 510);
		const known = f.db.prepare(
			`SELECT source,link FROM visits JOIN visit_referrers ON visit_referrers.id=referrer
				ORDER BY visits.rowid DESC LIMIT 1`,
		);
		expect(known.get()).toMatchObject({ source: '其他网站', link: null });
		await open(f, { referrer: 'https://mp.weixin.qq.com/s/abc' }, peer(600));
		expect(known.get()).toMatchObject({ source: '微信', link: null });
		await open(f, { referrer: link(3) }, peer(601));
		expect(known.get()).toMatchObject({ source: 'site-3.example.net' });

		f.tick(day);
		await open(f, { referrer: link(600) }, peer(600));
		expect(known.get()).toMatchObject({ source: 'site-600.example.net' });
	});

	it('打开一篇不存在的文章，不会把每一篇的正文都翻一遍', async () => {
		const f = await fixture();
		const asked: string[] = [];
		const prepare = f.db.prepare.bind(f.db);
		f.db.prepare = (sql) => {
			asked.push(sql);
			return prepare(sql);
		};
		await open(f, { page: { kind: 'post', slug: 'nowhere' } });
		const plans = asked
			.filter((sql) => sql.includes('publishedAt'))
			.map((sql) => prepare(`EXPLAIN QUERY PLAN ${sql}`).all('nowhere')[0]?.detail);
		expect(plans).toEqual([
			expect.stringContaining('(slug=?)'),
			expect.stringContaining('posts_former'),
		]);
	});
});

it('不留来源地址、浏览器标识与盐，隔天认不出是同一个人', async () => {
	const f = await fixture();
	const salts: Buffer[] = [];
	const { randomBytes } = f.deps;
	f.deps.randomBytes = (size) => {
		const bytes = randomBytes(size);
		salts.push(bytes);
		return bytes;
	};
	await f.restart();
	const visitors = () =>
		f.db
			.prepare('SELECT visitor FROM visits ORDER BY at')
			.all()
			.map((row) => row.visitor);
	const peer = '198.51.100.7';
	await open(f, {}, { peer });
	await open(f, { page: { kind: 'about' } }, { peer });
	// 换个地址或换个浏览器，都算另一位。
	await open(f, {}, { peer: '198.51.100.8' });
	await open(f, {}, { peer, agent: iphone });
	// 站点时区的零点是 16:00Z，差一毫秒都还是今天。
	f.tick(16 * hour - 1);
	await open(f, {}, { peer });
	const [today, again, neighbour, other, late] = visitors();
	expect([again, late]).toEqual([today, today]);
	expect(new Set([today, neighbour, other]).size).toBe(3);
	f.tick(1);
	await open(f, {}, { peer });
	expect(visitors()[5]).not.toBe(today);

	// 删掉的东西也还在数据库文件里，所以从来不能写进去：主库与预写日志逐字节找。
	const file = f.db.location() ?? '';
	const saved = Buffer.concat([readFileSync(file), readFileSync(`${file}-wal`)]);
	expect(salts).toHaveLength(2);
	expect(saved.includes('Chrome')).toBe(true);
	for (const secret of [...salts, peer, 'AppleWebKit']) expect(saved.includes(secret)).toBe(false);
});

it('进度只增不减，只认一天之内打开的', async () => {
	const f = await fixture();
	const id = await open(f);
	const saved = () => ({
		...f.db.prepare('SELECT seconds,depth FROM visits WHERE id=?').get(id),
	});
	await progress(f, id, 30, 50);
	await progress(f, id, 20, 80);
	expect(saved()).toEqual({ seconds: 30, depth: 80 });
	await progress(f, id, 45, 10);
	expect(saved()).toEqual({ seconds: 45, depth: 80 });
	await progress(f, randomUUID(), 99, 99);
	expect(recorded(f)).toBe(1);
	f.tick(day - 1);
	await progress(f, id, 50, 80);
	expect(saved()).toEqual({ seconds: 50, depth: 80 });
	f.tick(1);
	await progress(f, id, 60, 100);
	expect(saved()).toEqual({ seconds: 50, depth: 80 });
});

it('只收约定的前台按约定的样子送来的', async () => {
	const f = await fixture();
	await f.login();
	const id = randomUUID();
	const data = { id, page: { kind: 'home' }, referrer: '', device: 'desktop' };
	const headers = { 'User-Agent': chrome };
	const send = (options: Parameters<Fixture['request']>[1]) =>
		f.request('visitStart', { auth: '', data, headers, ...options });
	for (const origin of [null, 'https://example.com', 'https://other.example.net'])
		await failure(send({ origin }), 403, 'forbidden');
	await failure(
		f.request('visitProgress', { auth: '', origin: null, params: { id }, data: {} }),
		403,
		'forbidden',
	);
	await failure(
		send({ headers: { ...headers, 'Content-Type': 'application/json' } }),
		400,
		'invalid_input',
	);
	for (const wrong of [
		{ ...data, title: '多余的' },
		{ ...data, page: { kind: 'home', slug: 'a' } },
		{ ...data, id: '不是编号' },
		{ ...data, page: { kind: 'missing', path: `/${'a'.repeat(300)}` } },
	])
		await failure(send({ data: wrong }), 400, 'invalid_input');
	await failure(send({ data: { ...data, referrer: 'a'.repeat(4096) } }), 413, 'payload_too_large');
	for (const wrong of [
		{ seconds: -1, depth: 0 },
		{ seconds: c.maxVisitSeconds + 1, depth: 0 },
		{ seconds: 1, depth: 101 },
	])
		await failure(
			f.request('visitProgress', { auth: '', params: { id }, data: wrong }),
			400,
			'invalid_input',
		);
	expect(recorded(f)).toBe(0);
	const closed = await fixture({ readerOrigin: '' });
	await failure(closed.request('visitStart', { auth: '', data, headers }), 403, 'forbidden');
});

it('报表要有读取内容的权限，范围只认约定的几个', async () => {
	const f = await fixture();
	await f.login();
	await failure(f.request('visitReport', { auth: '' }), 401, 'unauthenticated');
	const { token: weak } = await f.token(['comments:read']);
	await failure(f.request('visitReport', { auth: `Bearer ${weak}` }), 403, 'forbidden');
	await failure(f.request('visitReport', { query: '?range=decade' }), 400, 'invalid_input');
	const { token } = await f.token(['content:read']);
	const { range } = await success(
		c.visitReportSchema,
		f.request('visitReport', { auth: `Bearer ${token}` }),
	);
	expect(range).toBe('week');
});

it('走势按范围分格，前一段截到同一个钟点', async () => {
	const f = await fixture();
	await f.login();
	// 站点时区 2026-01-01 08:00。先记昨天八点与九点各一次、两周前一次、去年三月一次。
	const now = f.deps.now().getTime();
	const at = async (time: number, peer: string) => {
		f.tick(time - f.deps.now().getTime());
		await open(f, {}, { peer });
	};
	await at(Date.parse('2025-03-05T00:00:00Z'), '192.0.2.1');
	await at(now - 14 * day, '192.0.2.1');
	await at(now - day, '192.0.2.1');
	await at(now - day + hour, '192.0.2.2');
	await at(now, '192.0.2.1');
	await at(now, '192.0.2.1');

	const today = await report(f, 'today');
	expect(today).toMatchObject({
		from: '2026-01-01',
		to: '2026-01-01',
		totals: { views: 2, visitors: 1 },
		previous: { views: 1, visitors: 1 },
	});
	expect(today.series.map(({ at }) => at)).toEqual(
		Array.from({ length: 9 }, (_, i) => `2026-01-01T0${i}`),
	);
	expect(today.series.map(({ views }) => views)).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 2]);

	const month = await report(f, 'month');
	expect(month).toMatchObject({ from: '2025-12-03', totals: { views: 5, visitors: 4 } });
	expect(month.series).toHaveLength(30);
	expect(month.series.at(-2)).toEqual({ at: '2025-12-31', views: 2, visitors: 2, posts: [] });

	const year = await report(f, 'year');
	expect(year).toMatchObject({ from: '2025-02-01', totals: { views: 6, visitors: 5 } });
	expect(year.series).toHaveLength(12);
	expect(year.series[1]).toEqual({ at: '2025-03', views: 1, visitors: 1, posts: [] });

	const all = await report(f, 'all');
	expect(all).toMatchObject({ from: '2025-03-05', previous: null, totals: { views: 6 } });
	expect(all.series[0]?.at).toBe('2025-03');
	expect(all.series).toHaveLength(11);
});

it('前一段还没有统计满时不拿来比', async () => {
	const f = await fixture();
	await f.login();
	await open(f);
	const compared = async () => {
		const ranges = ['today', 'week', 'month', 'year'] as const;
		const reports = await Promise.all(ranges.map((range) => report(f, range)));
		return ranges.filter((_, i) => reports[i]?.previous);
	};
	// 头一天是从半道上开始记的，也不算满。
	for (const [days, expected] of [
		[1, []],
		[2, ['today']],
		[13, ['today']],
		[14, ['today', 'week']],
		[59, ['today', 'week']],
		[60, ['today', 'week', 'month']],
		[400, ['today', 'week', 'month']],
	] as const) {
		f.tick(Date.parse('2026-01-01') + days * day - f.deps.now().getTime());
		await f.login();
		expect(await compared(), `第 ${days} 天`).toEqual(expected);
	}
	expect((await report(f)).since).toBe('2026-01-01');
});

it('走势里写着那时发布了哪几篇，日子按站点时区算，撤回与删掉的不算', async () => {
	const f = await fixture();
	await f.login();
	const posts = [];
	for (const title of ['早上的', '早上的第二篇', '撤回的', '删掉的']) {
		posts.push(await publish(f, { title, slug: `post-${posts.length}` }));
		f.tick(minute);
	}
	const [, , withdrawn, trashed] = posts as c.Post[];
	await success(c.postSchema, f.request('postUnpublish', { params: { id: withdrawn?.id ?? '' } }));
	expect((await f.request('postDelete', { params: { id: trashed?.id ?? '' } })).status).toBe(204);
	// 站点时区的零点是 16:00Z。
	f.tick(Date.parse('2026-01-01T16:00:00Z') - f.deps.now().getTime());
	await f.login();
	await publish(f, { title: '过了零点的', slug: 'late' });

	const told = async (range: c.VisitRange) =>
		(await report(f, range)).series.flatMap(({ at, posts }) => posts.map((title) => [at, title]));
	expect(await told('week')).toEqual([
		['2026-01-01', '早上的'],
		['2026-01-01', '早上的第二篇'],
		['2026-01-02', '过了零点的'],
	]);
	expect(await told('today')).toEqual([['2026-01-02T00', '过了零点的']]);
	expect(await told('year')).toHaveLength(3);
});

it('两位访客轮流打开，各份名单里都只数成两位', async () => {
	const f = await fixture();
	await f.login();
	for (const peer of ['192.0.2.1', '192.0.2.2', '192.0.2.1', '192.0.2.2']) {
		await open(f, { referrer: 'https://www.google.com/' }, { peer });
		f.tick(hour);
	}
	const { totals, series, pages, sources } = await report(f);
	for (const item of [totals, series.at(-1), pages[0], sources[0]])
		expect(item).toMatchObject({ views: 4, visitors: 2 });
});

it('名单从多到少排，停留取中间那个，读过九成五就算读到底', async () => {
	const f = await fixture();
	await f.login();
	await publish(f, { title: '后来居上', slug: 'later' });
	await open(f);
	for (const [seconds, depth] of [
		[600, 95],
		[10, 94],
		[20, 100],
	] as const)
		await progress(f, await open(f, { page: { kind: 'post', slug: 'later' } }), seconds, depth);
	const { pages } = await report(f);
	expect(pages.map(({ title, views }) => [title, views])).toEqual([
		['后来居上', 3],
		['首页', 1],
	]);
	expect(pages[0]).toMatchObject({ seconds: 20, finished: 0.667 });
});

it('名单列到一百项、每项十个网址，给 Agent 的再少一些', async () => {
	const f = await fixture();
	await f.login();
	for (let i = 0; i < 101; i++) {
		const peer = `198.51.100.${i}`;
		await open(f, { referrer: `https://site-${i}.example.net/` }, { peer });
		await open(f, { page: { kind: 'missing', path: `/${i}` } }, { peer });
	}
	for (let i = 0; i < 11; i++) await open(f, { referrer: `https://site-7.example.net/${i}` });
	await open(f, { referrer: `${readerOrigin}/about/` });
	await open(f, { page: { kind: 'missing', path: '/7' } });
	const { totals, pages, sources, missing } = await report(f);
	expect(missing).toHaveLength(100);
	expect(sources).toHaveLength(100);
	expect(sources[1]).toMatchObject({ name: 'site-7.example.net', views: 12 });
	expect(sources[1]?.links).toHaveLength(10);
	expect(pages[0]?.sources).toHaveLength(10);
	expect(pages[0]?.sources[0]).toEqual({ name: 'site-7.example.net', views: 12 });
	// 名单截短了，合计仍是全部的。
	expect(totals).toMatchObject({ views: 101 + 101 + 11 + 1 + 1, inside: 1, missing: 102 });
});

it('改了时区以后，刚才记下的还算在今天', async () => {
	const f = await fixture();
	await f.login();
	await open(f);
	const site = await success(c.siteSettingsSchema, f.request('siteSettingsGet'));
	await success(
		c.siteSettingsSchema,
		f.request('siteSettingsUpdate', { data: { ...site, timezone: 'America/New_York' } }),
	);
	// 上海已经是 1 日早上八点，纽约还是 31 日晚上七点。
	for (const range of c.visitRangeSchema.options) {
		const { since, to, totals, series } = await report(f, range);
		expect([since, to]).toEqual(['2025-12-31', '2025-12-31']);
		expect(totals.views).toBe(1);
		expect(series.at(-1)?.views).toBe(1);
	}
	expect((await report(f, 'today')).series.at(-1)?.at).toBe('2025-12-31T19');
});

it.each([
	['秋天拨回一小时', '2026-10-31T14:30:00Z', 25],
	['春天拨快一小时', '2026-03-07T15:30:00Z', 23],
])('%s的那天，前一段仍截到钟面上的同一个时刻', async (_, yesterday, hours) => {
	const f = await fixture();
	await f.login();
	await open(f);
	const site = await success(c.siteSettingsSchema, f.request('siteSettingsGet'));
	await success(
		c.siteSettingsSchema,
		f.request('siteSettingsUpdate', { data: { ...site, timezone: 'America/New_York' } }),
	);
	// 昨天十点半与它的下一分钟各来一位；今天十点半时，前一段只该算上头一位。
	f.tick(Date.parse(yesterday) - f.deps.now().getTime());
	await open(f, {}, { peer: '192.0.2.1' });
	f.tick(minute);
	await open(f, {}, { peer: '192.0.2.2' });
	f.tick(hours * hour - minute);
	await f.login();
	expect((await report(f, 'today')).previous).toEqual({ views: 1, visitors: 1 });
});

it('删掉几天的记录，别的日子不动，没人用着的条目一起清掉', async () => {
	const f = await fixture();
	await f.login();
	const spam = 'https://spam.example.net/a';
	await open(f, { referrer: 'https://www.google.com/' });
	f.tick(day);
	await open(f, { page: { kind: 'missing', path: '/a' }, referrer: spam }, { agent: iphone });
	await open(f, { referrer: spam });
	f.tick(day);
	await open(f);
	const clear = (query: string, auth?: string) =>
		f.request('visitClear', { query, ...(auth === undefined ? {} : { auth }) });
	await failure(clear('?from=2026-01-02&to=2026-01-01'), 400, 'invalid_input');
	await failure(clear(''), 400, 'invalid_input');
	const { token } = await f.token(['content:read', 'content:write', 'content:publish']);
	await failure(clear('?from=2026-01-02&to=2026-01-02', `Bearer ${token}`), 403, 'forbidden');
	expect(recorded(f)).toBe(4);

	expect(await success(c.visitClearedSchema, clear('?from=2026-01-02&to=2026-01-02'))).toEqual({
		removed: 2,
	});
	const { series, sources, missing } = await report(f);
	expect(series.slice(-3).map(({ views }) => views)).toEqual([1, 0, 1]);
	expect(sources.map(({ name }) => name).sort()).toEqual(['直接打开', '谷歌'].sort());
	expect(missing).toEqual([]);
	const left = (table: string) => f.db.prepare(`SELECT * FROM ${table}`).all();
	expect(left('visit_pages')).toHaveLength(1);
	expect(left('visit_referrers')).toHaveLength(2);
	expect(left('visit_clients')).toHaveLength(1);
	const { items } = await success(c.activityListResponseSchema, f.request('activityList'));
	expect(items[0]).toMatchObject({ action: 'visits.clear', subject: '2026-01-02' });
	// 清掉的地址再有人来，照样记。
	await open(f, { referrer: spam });
	expect((await report(f)).sources.map(({ name }) => name)).toContain('spam.example.net');
});

it('还没有人来过，各份名单都是空的', async () => {
	const f = await fixture();
	await f.login();
	expect(await report(f, 'all')).toEqual({
		range: 'all',
		from: '2026-01-01',
		to: '2026-01-01',
		since: null,
		totals: { views: 0, visitors: 0, seconds: null, finished: null, inside: 0, missing: 0 },
		previous: null,
		series: [{ at: '2026-01', views: 0, visitors: 0, posts: [] }],
		full: [],
		pages: [],
		sources: [],
		devices: [],
		browsers: [],
		systems: [],
		missing: [],
	});
});

it('改了网址还是同一篇，撤回后读者手里的旧页面照样算，删掉的合成一项', async () => {
	const f = await fixture();
	await f.login();
	const moved = await publish(f, { title: '改了网址', slug: 'old' });
	await open(f, { page: { kind: 'post', slug: 'old' } });
	const params = { id: moved.id };
	await success(
		c.postSchema,
		f.request('postUpdate', { params, data: { expectedVersion: moved.version, slug: 'new' } }),
	);
	for (const slug of ['old', 'new'])
		await progress(f, await open(f, { page: { kind: 'post', slug } }), 30, 50);
	const gone = [];
	for (const slug of ['trashed', 'purged']) {
		const post = await publish(f, { title: slug, slug });
		await progress(f, await open(f, { page: { kind: 'post', slug } }), 10, 50);
		expect((await f.request('postDelete', { params: { id: post.id } })).status).toBe(204);
		gone.push(post.id);
	}
	expect((await f.request('trashPostPurge', { params: { id: gone[1] ?? '' } })).status).toBe(204);
	const { pages, totals } = await report(f);
	expect(pages.map(({ title, postId, views }) => [title, postId, views])).toEqual([
		['改了网址', moved.id, 3],
		['已删除的文章', null, 2],
	]);
	// 合成一项的几篇，停留各算一次。
	expect(totals).toMatchObject({ views: 5, seconds: 20, finished: 0 });
});

it('找不到的地址里混进的控制字符换掉，免得打乱后台与表格', async () => {
	const f = await fixture();
	await f.login();
	await open(f, { page: { kind: 'missing', path: '/a\n\u202Eb\uD800' } });
	expect((await report(f)).missing[0]?.path).toBe('/a\uFFFD\uFFFDb\uFFFD');
});

describe('来源与浏览器', () => {
	it.each([
		['https://www.google.com.hk/', '谷歌', 'search'],
		['https://cn.bing.com/search', '必应', 'search'],
		['https://m.baidu.com/', '百度', 'search'],
		['https://tieba.baidu.com/p/1', '百度贴吧', 'social'],
		['https://link.zhihu.com/', '知乎', 'social'],
		['https://t.co/abc', 'X', 'social'],
		['https://weixin110.qq.com/cgi-bin/x', '微信', 'social'],
		['https://wx.qq.com/', '微信', 'social'],
		['https://y.qq.com/', 'QQ', 'social'],
		['android-app://com.google.android.googlequicksearchbox/', '谷歌', 'search'],
		['https://www.example.net/', 'example.net', 'site'],
		['https://netflix.com/', 'netflix.com', 'site'],
		['https://google.example.com/', 'google.example.com', 'site'],
		['https://xn--fiq228c.example/', '中文.example', 'site'],
		['https://192.0.2.1:8080/a', '192.0.2.1', 'site'],
		['http://[2001:db8::1]/a', '[2001:db8::1]', 'site'],
		['https://=hyperlink("example.net","点我")/', '直接打开', 'direct'],
		['https://-1+2.example/', '直接打开', 'direct'],
		[`https://${'a'.repeat(260)}/`, '直接打开', 'direct'],
		['', '直接打开', 'direct'],
		['about:blank', '直接打开', 'direct'],
	])('%s 是 %s', (referrer, name, kind) => {
		const { source } = describeSource(referrer, chrome, readerOrigin);
		expect(source).toBe(name);
		expect(sourceKind(source)).toBe(kind);
	});

	it('只有带路径的引荐页才留网址，站内的都留', () => {
		const link = (referrer: string) => describeSource(referrer, chrome, readerOrigin).link;
		expect(link('https://example.net/')).toBeNull();
		expect(link('https://example.net/a?b=1#c')).toBe('https://example.net/a');
		expect(link('android-app://com.example/a')).toBeNull();
		expect(link(`${readerOrigin}/`)).toBe(`${readerOrigin}/`);
		// 编码以后太长的不留。
		expect(link(`https://example.net/${'长'.repeat(50)}`)).toHaveLength(470);
		expect(link(`https://example.net/${'长'.repeat(60)}`)).toBeNull();
	});

	it('没有引荐页时看是不是在应用里打开的', () => {
		const wechat = `${iphone} MicroMessenger/8.0.50`;
		expect(describeSource('', wechat, readerOrigin).source).toBe('微信');
		expect(describeSource('https://example.net/', wechat, readerOrigin).source).toBe('example.net');
		expect(describeSource('', `${iphone} MQQBrowser/15.0`, readerOrigin).source).toBe('直接打开');
	});

	it.each([
		[chrome, 'desktop', 'Chrome', 'Windows'],
		[`${chrome} Edg/143.0.0.0`, 'desktop', 'Edge', 'Windows'],
		[iphone, 'phone', 'Safari', 'iOS'],
		[
			'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15',
			'tablet',
			'Safari',
			'iPadOS',
		],
		[
			'Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0',
			'desktop',
			'Firefox',
			'Linux',
		],
		[
			'Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36 MicroMessenger/8.0.50',
			'phone',
			'微信',
			'Android',
		],
		['curl/8.0', 'desktop', '其他', '其他'],
	] as const)('认出 %s', (agent, device, browser, system) => {
		expect(describeAgent(agent, device)).toEqual({ browser, system });
	});

	it('爬虫与检测工具认得出，名字里碰巧带 bot 的手机不算', () => {
		for (const agent of [
			...['bingbot/2.0', 'Baiduspider', 'HeadlessChrome/143', 'Chrome-Lighthouse'],
			`${chrome} (compatible; GoogleOther)`,
		])
			expect(isRobot(agent), agent).toBe(true);
		expect(isRobot('Mozilla/5.0 (Linux; Android 13; CUBOT X70) Chrome/143')).toBe(false);
		expect(isRobot(chrome)).toBe(false);
	});
});

it('日期与钟点按站点时区算', () => {
	const at = new Date('2026-01-01T15:59:59.500Z');
	expect(siteTime(at, 'Asia/Shanghai')).toEqual({
		day: 20454,
		hour: 23,
		local: Date.parse('2026-01-01T23:59:59Z'),
	});
	expect(siteTime(at, 'America/New_York')).toMatchObject({ day: 20454, hour: 10 });
	expect(siteTime(new Date('2026-01-01T16:00:00Z'), 'Asia/Shanghai')).toMatchObject({
		day: 20455,
		hour: 0,
	});
});
