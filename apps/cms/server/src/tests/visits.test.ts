import { randomUUID } from 'node:crypto';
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
		totals: { views: 4, visitors: 2, seconds: 31, finished: 0.5 },
		previous: { views: 0, visitors: 0 },
		series: [
			...['2025-12-26', '2025-12-27', '2025-12-28', '2025-12-29', '2025-12-30', '2025-12-31'].map(
				(at) => ({ at, views: 0, visitors: 0 }),
			),
			{ at: '2026-01-01', views: 4, visitors: 2 },
		],
		pages: [
			{
				page: 'post',
				title: '有人看的文章',
				postId: post.id,
				views: 2,
				visitors: 2,
				seconds: 31,
				finished: 0.5,
			},
			{
				page: 'home',
				title: '首页',
				postId: null,
				views: 1,
				visitors: 1,
				seconds: null,
				finished: null,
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

	it('一天最多两万行，隔天重新算', async () => {
		const f = await fixture();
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
	});
});

it('不留来源地址与浏览器标识，盐过了当天就删，隔天认不出是同一个人', async () => {
	const f = await fixture();
	const visitors = () =>
		f.db
			.prepare('SELECT visitor FROM visits ORDER BY at')
			.all()
			.map((row) => row.visitor);
	const salts = () =>
		f.db
			.prepare('SELECT hex(salt) AS salt FROM visit_salt')
			.all()
			.map((row) => row.salt);
	await open(f, {}, { peer: '198.51.100.7' });
	await open(f, { page: { kind: 'about' } }, { peer: '198.51.100.7' });
	// 重启不能让同一天的同一个人变成两个。
	await f.restart();
	await open(f, {}, { peer: '198.51.100.7' });
	const [today] = visitors();
	expect(visitors()).toEqual([today, today, today]);
	const [salt] = salts();
	expect(salts()).toHaveLength(1);

	// 站点时区的零点是 16:00Z，差一毫秒都还是今天。
	await f.advance(16 * hour - 1);
	expect(salts()).toEqual([salt]);
	await f.advance(1);
	expect(salts()).toEqual([]);
	await open(f, {}, { peer: '198.51.100.7' });
	expect(visitors()).toHaveLength(4);
	expect(visitors()[3]).not.toBe(today);
	expect(salts()).toHaveLength(1);
	expect(salts()).not.toEqual([salt]);

	const tables = f.db
		.prepare("SELECT name FROM sqlite_schema WHERE type='table'")
		.all()
		.map(({ name }) => JSON.stringify(f.db.prepare(`SELECT * FROM "${name}"`).all()));
	expect(tables.join()).toContain('Chrome');
	expect(tables.join()).not.toMatch(/198\.51\.100|AppleWebKit/);
});

it('没赶上定时的清理，下一位访客来时也会换掉旧盐', async () => {
	const f = await fixture();
	await open(f);
	f.tick(day);
	await open(f);
	expect(f.db.prepare('SELECT count(*) AS n FROM visit_salt').get()?.n).toBe(1);
	expect(f.db.prepare('SELECT count(DISTINCT visitor) AS n FROM visits').get()?.n).toBe(2);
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
	expect(month.series.at(-2)).toEqual({ at: '2025-12-31', views: 2, visitors: 2 });

	const year = await report(f, 'year');
	expect(year).toMatchObject({ from: '2025-02-01', totals: { views: 6, visitors: 5 } });
	expect(year.series).toHaveLength(12);
	expect(year.series[1]).toEqual({ at: '2025-03', views: 1, visitors: 1 });

	const all = await report(f, 'all');
	expect(all).toMatchObject({ from: '2025-03-05', previous: null, totals: { views: 6 } });
	expect(all.series[0]?.at).toBe('2025-03');
	expect(all.series).toHaveLength(11);
});

it('还没有人来过，各份名单都是空的', async () => {
	const f = await fixture();
	await f.login();
	expect(await report(f, 'all')).toEqual({
		range: 'all',
		from: '2026-01-01',
		to: '2026-01-01',
		totals: { views: 0, visitors: 0, seconds: null, finished: null },
		previous: null,
		series: [{ at: '2026-01', views: 0, visitors: 0 }],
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
		['android-app://com.google.android.googlequicksearchbox/', '谷歌', 'search'],
		['https://www.example.net/', 'example.net', 'site'],
		['https://netflix.com/', 'netflix.com', 'site'],
		['https://google.example.com/', 'google.example.com', 'site'],
		['https://xn--fiq228c.example/', '中文.example', 'site'],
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
		for (const agent of ['bingbot/2.0', 'Baiduspider', 'HeadlessChrome/143', 'Chrome-Lighthouse'])
			expect(isRobot(agent), agent).toBe(true);
		expect(isRobot('Mozilla/5.0 (Linux; Android 13; CUBOT X70) Chrome/143')).toBe(false);
		expect(isRobot(chrome)).toBe(false);
	});
});

it('日期与钟点按站点时区算', () => {
	const at = new Date('2026-01-01T15:59:59.500Z');
	expect(siteTime(at, 'Asia/Shanghai')).toEqual({ day: 20454, hour: 23, left: 1000 });
	expect(siteTime(at, 'America/New_York')).toMatchObject({ day: 20454, hour: 10 });
	expect(siteTime(new Date('2026-01-01T16:00:00Z'), 'Asia/Shanghai')).toMatchObject({
		day: 20455,
		hour: 0,
	});
});
