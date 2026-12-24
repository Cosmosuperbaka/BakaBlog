// @vitest-environment happy-dom

import type { SiteSettings, VisitRange, VisitReport } from '@bakablog/contract';
import { flushSync, mount, tick, unmount } from 'svelte';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { rebuild } from '../components/system/rebuild.ts';
import { toaster } from '../components/ui/overlays.svelte.ts';
import { ApiError } from '../lib/api.ts';
import { admin, api } from '../lib/app.ts';
import Visits from '../pages/Visits.svelte';
import { motionStage, resetStage } from './motion-stage.ts';

const place = vi.hoisted(() => ({
	search: '',
	readerOrigin: 'https://blog.example.com' as string | null,
	hooked: true,
}));
vi.mock('../lib/app.ts', async () => ({
	api: (await import('../lib/api.ts')).createClient(),
	admin: {
		get readerOrigin() {
			return place.readerOrigin;
		},
		deploy: {
			get hooked() {
				return place.hooked;
			},
			action: { busy: false },
		},
		query: () => new URLSearchParams(place.search),
		annotate: vi.fn((query: URLSearchParams) => {
			place.search = String(query);
		}),
	},
}));

vi.mock('../components/system/rebuild.ts', () => ({ rebuild: vi.fn() }));

const week = [3, 0, 2, 8, 1, 8, 4].map((views, i) => ({
	at: `2026-12-${19 + i}`,
	views,
	visitors: Math.ceil(views / 2),
	posts: i === 3 ? ['看海'] : [],
}));
const full: VisitReport = {
	range: 'week',
	from: '2026-12-19',
	to: '2026-12-25',
	since: '2026-10-01',
	totals: { views: 26, visitors: 14, seconds: 82, finished: 0.4, inside: 18, missing: 2 },
	previous: { views: 40, visitors: 14 },
	series: week,
	full: [],
	pages: [
		{
			page: 'post',
			title: '看海',
			postId: 'sea',
			views: 13,
			visitors: 9,
			seconds: 150,
			finished: 0.5,
			sources: [
				{ name: '知乎', views: 6 },
				{ name: '直接打开', views: 1 },
			],
			inside: 5,
		},
		{
			page: 'home',
			title: '首页',
			postId: null,
			views: 6,
			visitors: 6,
			seconds: null,
			finished: null,
			sources: [],
			inside: 6,
		},
		{
			page: 'post',
			title: '已删除的文章',
			postId: null,
			views: 1,
			visitors: 1,
			seconds: 9,
			finished: 0,
			sources: [],
			inside: 1,
		},
	],
	sources: [
		{
			name: '知乎',
			kind: 'social',
			views: 6,
			visitors: 5,
			links: [{ url: 'https://www.zhihu.com/question/1', views: 6 }],
		},
		{ name: '直接打开', kind: 'direct', views: 2, visitors: 2, links: [] },
	],
	devices: [{ name: '电脑', views: 26 }],
	browsers: Array.from({ length: 8 }, (_, i) => ({ name: `浏览器${i + 1}`, views: 8 - i })),
	systems: Array.from({ length: 6 }, (_, i) => ({ name: `系统${i + 1}`, views: 6 - i })),
	missing: [{ path: '/<b>旧地址</b>/', views: 2, links: [] }],
};
const nothing: VisitReport = {
	...full,
	totals: { views: 0, visitors: 0, seconds: null, finished: null, inside: 0, missing: 0 },
	previous: { views: 0, visitors: 0 },
	series: week.map(({ at }) => ({ at, views: 0, visitors: 0, posts: [] })),
	pages: [],
	sources: [],
	devices: [],
	browsers: [],
	systems: [],
	missing: [],
};

let app: ReturnType<typeof mount> | undefined;
let read: ReturnType<typeof vi.fn<(query: { range: VisitRange }) => Promise<VisitReport>>>;
let analytics: () => Promise<boolean>;
const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)];
const words = (selector: string) =>
	all(selector).map((node) => node.textContent.replace(/\s+/g, ' ').trim());
/** 图与名单下面的那几句小字。 */
const remarks = () => words('section p:not(.when, .key, .posts)');
const button = (name: string) => {
	const found = all('button').find((node) => node.textContent.trim() === name);
	if (!found) throw new Error(`没有「${name}」这个按钮`);
	return found;
};
const chosen = () => words('button[aria-pressed="true"]');
async function show(report: VisitReport = full) {
	read.mockImplementation(async ({ range }) => ({ ...report, range }));
	app = mount(Visits, { target: document.body });
	await settled();
}
async function settled() {
	await vi.waitFor(() => {
		flushSync();
		expect(all('[aria-busy="true"]')).toEqual([]);
	});
}

beforeEach(() => {
	motionStage();
	Object.assign(place, { search: '', readerOrigin: 'https://blog.example.com', hooked: true });
	vi.mocked(admin.annotate).mockClear();
	read = vi.fn();
	analytics = async () => true;
	Object.assign(api, {
		visitReport: read,
		siteSettingsGet: async () => ({ analytics: await analytics() }) as SiteSettings,
	});
});
afterEach(async () => {
	if (app) await unmount(app);
	app = undefined;
	resetStage();
});

it('四个大数字各带一句说明，前两个和前一段比', async () => {
	await show();
	expect(words('.figure')).toEqual([
		'打开 26次 比前 7 天少 35%',
		'访客 14人 和前 7 天一样多，隔天再来另算一位',
		'停留 1分22秒 中位数，一眼就走的不算',
		'读到底 40% 占文章打开次数',
	]);
});

it('前一段还没有统计满时说清楚，不硬比；全部没有前一段', async () => {
	await show({ ...full, previous: null });
	expect(words('.note').slice(0, 2)).toEqual(['开始统计还不久，暂时没得比', '隔天再来另算一位']);
	await unmount(app as object);
	place.search = 'range=today';
	await show({ ...full, previous: null });
	expect(words('.note')[1]).toBe('同一个人只算一位');
	await unmount(app as object);
	place.search = 'range=all';
	await show({ ...full, previous: null });
	expect(words('.note')[0]).toBe('从开始统计到现在');
});

it('文章能点进编辑页，页面与删掉的文章不能；占比按全部打开次数算', async () => {
	await show();
	const rows = all('tr[data-row]');
	expect(rows.map((row) => row.querySelector('a')?.getAttribute('href'))).toEqual([
		'/posts/sea',
		undefined,
		undefined,
	]);
	expect(rows[0]?.querySelector<HTMLElement>('.share')?.style.scale).toBe('0.5 1');
	expect(words('tr[data-row]:nth-child(2) .none')).toEqual(['停留—', '读到底—']);
});

it('来源写站外最多的那个，点开列全：余下的合成一项，站内的排在最后，加起来正好是打开次数', async () => {
	await show();
	const [sea, home] = all('.from');
	expect(sea?.textContent.replace(/\s+/g, ' ').trim()).toBe('来源 知乎 46%');
	expect(home?.textContent.replace(/\s+/g, ' ').trim()).toBe('来源 站内点开');
	expect(all('.from button')).toHaveLength(1);
	const more = sea?.querySelector('button') as HTMLButtonElement;
	more.click();
	await tick();
	expect(more.getAttribute('aria-expanded')).toBe('true');
	expect(words('.source')).toEqual([
		'知乎6次46%',
		'直接打开1次8%',
		'其他来源1次8%',
		'站内点开5次38%',
	]);
	more.click();
	await tick();
	expect(all('.source')).toEqual([]);
});

it('来源不算站内互相点开的，另写一句；全是站内的不列名单', async () => {
	await show();
	expect(remarks()).toContain('另有 18 次是在站内互相点开的，不算来源。');
	await unmount(app as object);
	await show({ ...full, sources: [], totals: { ...full.totals, inside: 26 } });
	expect(remarks()).toContain('都是在站内互相点开的。');
});

it('名单只列到最多的若干项时说一声，占比仍照全部来算', async () => {
	await show({ ...full, totals: { ...full.totals, views: 50, inside: 26, missing: 4 } });
	expect(remarks()).toEqual([
		'只列了最多的 3 项。另有 4 次打开的是找不到的地址，列在下面。',
		'只列了最多的 2 个。另有 26 次是在站内互相点开的，不算来源。',
		...[1, 8, 6, 1].map((count) => `只列了最多的 ${count} 个。`),
	]);
	expect(all('ol [data-row] .part')[0]?.textContent).toBe('25%');
});

it('来路的网址可以展开，读者那边来的字不当标记', async () => {
	await show();
	const [first, second] = all('ol [data-row]');
	expect(first?.querySelector('.part')?.textContent).toBe('75%');
	expect(second?.textContent).toContain('看不出从哪个网页来');
	const link = first?.querySelector<HTMLAnchorElement>('details a');
	expect(link?.getAttribute('href')).toBe('https://www.zhihu.com/question/1');
	expect(link?.rel).toBe('noopener noreferrer nofollow');
	expect(words('code')).toEqual(['/<b>旧地址</b>/']);
	expect(words('[data-row] .part').at(-1)).toBe('100%');
});

it('没有找不到的地址时不留空名单', async () => {
	await show({ ...full, missing: [] });
	expect(words('h2')).not.toContain('找不到的地址');
});

it('长名单先收着，展开后焦点到刚露出来的第一项；只多一项的不收', async () => {
	await show();
	expect(document.body.textContent).toContain('系统6');
	expect(document.body.textContent).not.toContain('浏览器6');
	button('还有 3 个').click();
	await tick();
	await tick();
	expect(document.activeElement?.querySelector('.name')?.textContent.trim()).toBe('浏览器6');
	expect(words('button').filter((text) => text.startsWith('还有'))).toEqual([]);
});

const slider = () => all('[role="slider"]')[0] as HTMLElement;
const reading = () => words('.when')[0];
const press = (key: string, init: KeyboardEventInit = {}) => {
	const event = new KeyboardEvent('keydown', {
		key,
		bubbles: true,
		cancelable: true,
		...init,
	});
	slider().dispatchEvent(event);
	flushSync();
	return event;
};

it('平时读最多的那一格，一样多取最近的', async () => {
	await show();
	expect(reading()).toBe('最多的是12月24日 周四');
	expect(words('.key')).toEqual(['打开 8 次', '访客 4 人']);
	expect(all('.cell.on')).toEqual([]);
});

it('发了文章的那一格画着圈，读到它时写出是哪几篇，没指着时说明圈是什么', async () => {
	await show();
	expect(all('.cell').findIndex((cell) => cell.querySelector('.ring'))).toBe(3);
	expect(words('.posts')).toEqual(['是发文的日子']);
	point('pointermove', 450);
	expect(words('.posts')).toEqual(['发布《看海》']);
	point('pointermove', 750);
	expect(words('.posts')).toEqual(['']);
	slider().focus();
	press('Home');
	for (let i = 0; i < 3; i++) press('ArrowRight');
	expect(slider().getAttribute('aria-valuetext')).toBe(
		'12月22日 周二，打开 8 次，访客 4 人，发布《看海》',
	);
});

it('按月看时不画圈，只在读到那一格时写；一篇也没发时整行都没有', async () => {
	place.search = 'range=year';
	const at = (month: number, posts: string[]) => ({
		at: `2026-${month}`,
		views: month,
		visitors: 1,
		posts,
	});
	await show({ ...full, series: [at(10, []), at(11, ['甲', '乙']), at(12, [])] });
	expect(all('.ring')).toEqual([]);
	expect(words('.posts')).toEqual(['']);
	slider().focus();
	press('ArrowLeft');
	expect(words('.posts')).toEqual(['发布 2 篇：《甲》《乙》']);
	await unmount(app as object);
	await show({ ...full, series: week.map((cell) => ({ ...cell, posts: [] })) });
	expect(all('.posts')).toEqual([]);
});

it('记满了的日子写在图下面', async () => {
	await show();
	expect(remarks().join('')).not.toContain('记满了');
	await unmount(app as object);
	await show({ ...full, full: ['2026-12-22', '2026-12-24'] });
	expect(remarks()[0]).toBe('12月22日、12月24日记满了，后来的没有记。');
});

it('键盘从最近一格起逐格走，到头停住，离开后放下', async () => {
	await show();
	slider().focus();
	flushSync();
	expect(reading()).toBe('12月25日 周五');
	expect(press('ArrowRight').defaultPrevented).toBe(true);
	expect(slider().getAttribute('aria-valuenow')).toBe('6');
	press('ArrowLeft');
	press('ArrowDown');
	expect(slider().getAttribute('aria-valuetext')).toBe('12月23日 周三，打开 1 次，访客 1 人');
	expect(all('.cell').findIndex((cell) => cell.classList.contains('on'))).toBe(4);
	press('Home');
	press('ArrowLeft');
	expect(reading()).toBe('12月19日 周六');
	press('End');
	expect(reading()).toBe('12月25日 周五');
	expect(press('ArrowLeft', { altKey: true }).defaultPrevented).toBe(false);
	expect(press('Tab').defaultPrevented).toBe(false);
	expect(reading()).toBe('12月25日 周五');
	slider().blur();
	flushSync();
	expect(reading()).toBe('最多的是12月24日 周四');
});

const point = (type: string, x: number, pointerType = 'mouse') => {
	slider().getBoundingClientRect = () => ({ left: 100, width: 700 }) as DOMRect;
	slider().dispatchEvent(new PointerEvent(type, { clientX: x, pointerType, bubbles: true }));
	flushSync();
};

it('鼠标指着哪一格读哪一格，移开就放下；点过的留着', async () => {
	await show();
	point('pointermove', 110);
	expect(reading()).toBe('12月19日 周六');
	point('pointermove', 799);
	expect(reading()).toBe('12月25日 周五');
	point('pointerleave', 900);
	expect(reading()).toBe('最多的是12月24日 周四');
	point('pointerdown', 210);
	point('pointermove', 310);
	expect(reading()).toBe('12月21日 周一');
	point('pointerleave', 900);
	expect(reading()).toBe('12月20日 周日');
});

it('手指左右滑也逐格读，抬起后留在那一格', async () => {
	await show();
	point('pointerdown', 110, 'touch');
	point('pointermove', 450, 'touch');
	point('pointermove', 2000, 'touch');
	point('pointerleave', 2000, 'touch');
	expect(reading()).toBe('12月22日 周二');
});

it('手指其实是在上下滚动页面时，不留下选中的格子', async () => {
	await show();
	point('pointerdown', 110, 'touch');
	point('pointercancel', 110, 'touch');
	expect(reading()).toBe('最多的是12月24日 周四');
});

it('今天还没到的钟点有位置，但读不到', async () => {
	const series = [5, 2].map((views, hour) => ({
		at: `2026-12-25T0${hour}`,
		views,
		visitors: views,
		posts: [],
	}));
	place.search = 'range=today';
	await show({ ...full, from: '2026-12-25', series });
	expect(all('.cell')).toHaveLength(24);
	expect(all('.bar')).toHaveLength(4);
	point('pointermove', 700);
	expect(reading()).toBe('最多的是0:00–1:00');
	expect(slider().getAttribute('aria-valuemax')).toBe('1');
});

it('读屏有一张同样数据的表', async () => {
	await show();
	const table = all('table').find((node) => node.querySelector('caption')?.textContent === '走势');
	const rows = [...(table?.querySelectorAll('tbody tr') ?? [])];
	expect(rows.map((row) => [...row.children].map((cell) => cell.textContent))).toEqual(
		week.map(({ at, views, visitors, posts }) => [
			expect.stringContaining(`12月${at.slice(-2)}日`),
			`${views}`,
			`${visitors}`,
			posts.length ? '发布《看海》' : '',
		]),
	);
});

it('从地址里读是哪一段，认不得的当没写', async () => {
	place.search = 'range=year';
	await show();
	expect(read).toHaveBeenLastCalledWith({ range: 'year' });
	expect(chosen()).toEqual(['近一年']);
	await unmount(app as object);
	place.search = 'range=decade';
	await show();
	expect(read).toHaveBeenLastCalledWith({ range: 'week' });
	expect(place.search).toBe('');
});

it('换一段时先留着上一份，读成了才写进地址；默认的那段不写', async () => {
	await show();
	let arrive = (_: VisitReport) => {};
	read.mockReturnValueOnce(new Promise((ok) => (arrive = ok)));
	button('近 30 天').click();
	flushSync();
	expect(chosen()).toEqual(['近 30 天']);
	expect(all('.report.stale')).toHaveLength(1);
	expect(words('.figure')[0]).toContain('26');
	expect(place.search).toBe('');
	arrive({ ...full, range: 'month', totals: { ...full.totals, views: 77 } });
	await settled();
	expect(all('.stale')).toEqual([]);
	expect(words('.figure')[0]).toContain('77');
	expect(place.search).toBe('range=month');
	button('近 7 天').click();
	await settled();
	expect(place.search).toBe('');
});

it('连着换两段，迟到的那份不算', async () => {
	await show();
	let late = (_: VisitReport) => {};
	read.mockReturnValueOnce(new Promise((ok) => (late = ok)));
	button('近一年').click();
	button('全部').click();
	await settled();
	late({ ...full, range: 'year' });
	await tick();
	flushSync();
	expect(chosen()).toEqual(['全部']);
	expect(place.search).toBe('range=all');
	expect(words('.figure')[0]).toContain('从开始统计到现在');
});

const waiting = () => all('[aria-label="正在读取访问记录"]');
it('第一次读时有占位，读不到时说一遍原因，重试读的还是那一段', async () => {
	place.search = 'range=month';
	read.mockRejectedValueOnce(new ApiError(503, 'internal', '数据库正忙'));
	read.mockResolvedValueOnce({ ...full, range: 'month' });
	app = mount(Visits, { target: document.body });
	flushSync();
	expect(waiting()).toHaveLength(1);
	await vi.waitFor(() => {
		flushSync();
		expect(words('[role="alert"]')).toEqual(['数据库正忙 重试']);
	});
	expect(waiting()).toEqual([]);
	expect(document.body.textContent).not.toContain('没有人来');
	button('重试').click();
	await settled();
	expect(read).toHaveBeenLastCalledWith({ range: 'month' });
	expect(words('[role="alert"]')).toEqual([]);
	expect(all('.figure')).toHaveLength(4);
});

it('换一段没读成：旧的淡着留在页面上，地址不变', async () => {
	await show();
	read.mockRejectedValueOnce(new ApiError(0, 'network', '网络请求失败'));
	button('近一年').click();
	await settled();
	expect(words('[role="alert"]')[0]).toContain('连不上服务器');
	expect(all('.report.stale')).toHaveLength(1);
	expect(place.search).toBe('');
});

it('一次都没有时只说没有人来，可以去看全部', async () => {
	await show(nothing);
	expect(words('h3, .empty')[0]).toContain('近 7 天没有人来');
	expect(all('.figure, [role="slider"], table')).toEqual([]);
	button('看全部').click();
	await settled();
	expect(place.search).toBe('range=all');
});

it('一条记录也没有时，不管看哪一段都说还没有人来过，直接给重新构建', async () => {
	place.search = 'range=today';
	await show({ ...nothing, since: null });
	expect(words('.empty')[0]).toContain('还没有人来过');
	expect(words('button')).not.toContain('看全部');
	expect(document.body.textContent).not.toContain('删除一段时间的记录');
	button('重新构建前台').click();
	expect(rebuild).toHaveBeenCalledOnce();
	await unmount(app as object);
	place.hooked = false;
	await show({ ...nothing, since: null });
	expect(words('button')).not.toContain('重新构建前台');
});

const field = (name: string) => all(`input[name="${name}"]`)[0] as HTMLInputElement;
function fill(name: string, value: string) {
	field(name).value = value;
	field(name).dispatchEvent(new Event('input', { bubbles: true }));
	flushSync();
}
it('删一段时间的记录：先填上眼前这一段，删完重读报表', async () => {
	await show({ ...full, since: '2026-12-20' });
	button('删除一段时间的记录').click();
	flushSync();
	expect([field('from').value, field('to').value]).toEqual(['2026-12-20', '2026-12-25']);
	expect([field('from').min, field('to').max]).toEqual(['2026-12-20', '2026-12-25']);
	expect(words('dialog a, dialog button')).toEqual(['下载一份备份', '取消', '删除这 6 天', '']);
	fill('from', '2026-12-24');
	const clear = vi.fn(async () => ({ removed: 3 }));
	Object.assign(api, { visitClear: clear });
	read.mockClear();
	button('删除这 2 天').click();
	await settled();
	expect(clear).toHaveBeenCalledWith({ from: '2026-12-24', to: '2026-12-25' });
	expect(all('dialog')[0]?.hasAttribute('open')).toBe(false);
	expect(read).toHaveBeenCalledOnce();
	expect(toaster.items.at(-1)?.message).toBe('删掉了 3 次打开');
});

it('没删成时框还开着，写明是哪里不对，报表不动', async () => {
	await show();
	button('删除一段时间的记录').click();
	flushSync();
	fill('from', '2026-12-26');
	Object.assign(api, {
		visitClear: () =>
			Promise.reject(
				new ApiError(400, 'invalid_input', '字段不合规', { to: '结束日期不能早于开始日期' }),
			),
	});
	read.mockClear();
	button('删除').click();
	await vi.waitFor(() => {
		flushSync();
		expect(words('dialog .error')).toEqual(['结束日期不能早于开始日期']);
	});
	expect(all('dialog')[0]?.hasAttribute('open')).toBe(true);
	expect(read).not.toHaveBeenCalled();
});

it('这一段没有、前一段有时，留着大数字作比较', async () => {
	place.search = 'range=today';
	await show({ ...nothing, previous: { views: 5, visitors: 3 } });
	expect(words('.figure')).toEqual([
		'打开 0次 比昨天这时候少 5 次',
		'访客 0人 比昨天这时候少 3 人',
		'停留 — 中位数，一眼就走的不算',
		'读到底 — 占文章打开次数',
	]);
	expect(document.body.textContent).toContain('今天还没有人来');
	expect(all('[role="slider"]')).toEqual([]);
});

it('统计关着：没有数字时说明原因并带去设置，有旧数字时提示在上面', async () => {
	analytics = async () => false;
	await show(nothing);
	expect(document.body.textContent).toContain('统计关着');
	expect(document.body.textContent).not.toContain('没有人来');
	expect(all('.empty a').map((node) => node.getAttribute('href'))).toEqual(['/settings']);
	await unmount(app as object);
	await show();
	expect(words('.notice')[0]).toContain('统计关着');
	expect(all('.figure')).toHaveLength(4);
});

it('没有开放前台来源：说清要配什么，这时不提开关', async () => {
	place.readerOrigin = null;
	analytics = async () => false;
	await show(nothing);
	expect(document.body.textContent).toContain('CMS_READER_ORIGIN');
	expect(document.body.textContent).not.toContain('统计关着');
});

it('读不到站点设置时照样给报表，不乱说统计关着', async () => {
	analytics = () => Promise.reject(new ApiError(500, 'internal', '坏了'));
	await show();
	expect(all('.figure')).toHaveLength(4);
	expect(words('.notice')).toEqual([]);
});
