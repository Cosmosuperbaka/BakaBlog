import type { DatabaseSync } from 'node:sqlite';
import { maxDailyVisits, type VisitRange, type VisitReport } from '@bakablog/contract';
import type { Documents } from './db.ts';
import type { Dependencies } from './deps.ts';
import { dayLength, isoDay, monthStart, siteTime } from './site-time.ts';
import { inside, sourceKind } from './visit-names.ts';

/** 页面最多列几项。 */
const pagesListed = 100;
/** 来源与找不到的地址各最多列几项，每一项下面最多几个网址。 */
export interface ReportLists {
	items: number;
	links: number;
}
/** 读过这里就算读到底：文末还有上下篇与留言，很少有人正好停在最后一行。 */
const finishedDepth = 95;

/** 一项的累计。同一位访客的行挨在一起，记着上一位是谁就能数出人数。 */
interface Tally {
	views: number;
	visitors: number;
	last: number;
	seconds: number[];
	finished: number;
}
const tally = (): Tally => ({ views: 0, visitors: 0, last: 0, seconds: [], finished: 0 });
function add(item: Tally, person: number) {
	item.views++;
	if (item.last === person) return;
	item.last = person;
	item.visitors++;
}

const traffic = ({ views, visitors }: Tally) => ({ views, visitors });
const byViews = (a: { views: number }, b: { views: number }) => b.views - a.views;
const top = <T extends { item: Tally }>(items: T[], count: number) =>
	items
		.filter(({ item }) => item.views)
		.sort((a, b) => byViews(a.item, b.item))
		.slice(0, count);
function median(values: number[]) {
	if (!values.length) return null;
	const sorted = Int32Array.from(values).sort();
	const half = sorted.length >> 1;
	const upper = sorted[half] as number;
	return sorted.length % 2 ? upper : Math.round(((sorted[half - 1] as number) + upper) / 2);
}
const share = (part: number, whole: number) =>
	whole ? Math.round((part / whole) * 1000) / 1000 : null;

type PageItem = VisitReport['pages'][number];
const pageTitle: Record<Exclude<PageItem['page'], 'post'>, string> = {
	home: '首页',
	posts: '全部文章',
	friends: '友链',
	about: '关于',
	search: '搜索',
	credits: '致谢',
};

/**
 * 要列出来的页面，以及每个编号的次数记在谁头上。找不到的地址与引荐网址是外人写的，
 * 条数和长短都说不准，这里只取编号，排出名次以后再逐条取原文。
 */
function readPages(db: DatabaseSync) {
	const items: Tally[] = [];
	const pages = new Map<string, Pick<PageItem, 'page' | 'title' | 'postId'> & { item: Tally }>();
	const missing = new Map<number, { id: number; item: Tally; from: Map<number, number> }>();
	for (const row of db
		.prepare(`SELECT visit_pages.id,page,posts.id AS post_id,posts.data->>'title' AS title
			FROM visit_pages LEFT JOIN posts ON posts.id=post_id AND deleted_at IS NULL`)
		.all()) {
		const id = Number(row.id);
		const item = tally();
		items[id] = item;
		if (row.page === 'missing') {
			missing.set(id, { id, item, from: new Map() });
			continue;
		}
		const page = row.page as PageItem['page'];
		const postId = row.post_id === null ? null : String(row.post_id);
		// 删掉的与回收站里的文章都没有编号，归成一项。
		const key = postId ?? page;
		const known = pages.get(key);
		if (known) items[id] = known.item;
		else {
			const title = page !== 'post' ? pageTitle[page] : postId ? String(row.title) : '已删除的文章';
			pages.set(key, { page, title, postId, item });
		}
	}
	return { items, pages, missing };
}

function readReferrers(db: DatabaseSync) {
	const items: Tally[] = [];
	const linked = new Set<number>();
	const sources = new Map<string, { item: Tally; ids: number[] }>();
	for (const { id, source, has_link } of db
		.prepare('SELECT id,source,link IS NOT NULL AS has_link FROM visit_referrers')
		.all()) {
		if (has_link) linked.add(Number(id));
		if (source === inside) continue;
		const found = sources.get(String(source)) ?? { item: tally(), ids: [] };
		sources.set(String(source), found);
		found.ids.push(Number(id));
		items[Number(id)] = found.item;
	}
	return { items, linked, sources };
}

export function visitReport(
	{ db, now }: Dependencies,
	store: Documents,
	range: VisitRange,
	lists: ReportLists = { items: 100, links: 10 },
): VisitReport {
	const time = now();
	const { timezone } = store.settings.get('site');
	const { day: today, hour: thisHour, local } = siteTime(time, timezone);
	const first = db.prepare('SELECT min(day) AS day FROM visits').get()?.day;
	const from = {
		today,
		week: today - 6,
		month: today - 29,
		year: monthStart(today, 11),
		all: Math.min(Number(first ?? today), today),
	}[range];
	const length = today - from + 1;

	// 走势的格子先摆好，没人来的那几格也在。cells 按钟点或第几天找到自己那一格，同一个月的几天是同一格。
	const hourly = range === 'today';
	const precision = range === 'year' || range === 'all' ? 'yyyy-mm'.length : 'yyyy-mm-dd'.length;
	const series: { at: string; item: Tally }[] = [];
	const cells = Array.from({ length: hourly ? thisHour + 1 : length }, (_, i) => {
		const at = hourly
			? `${isoDay(today)}T${String(i).padStart(2, '0')}`
			: isoDay(from + i).slice(0, precision);
		if (series.at(-1)?.at !== at) series.push({ at, item: tally() });
		return series.at(-1)?.item as Tally;
	});
	const pages = readPages(db);
	const referrers = readReferrers(db);
	const clients = db.prepare('SELECT * FROM visit_clients').all();
	const total = tally();
	const byDay: number[] = [];
	const byReferrer: number[] = [];
	const byClient: number[] = [];

	let person = 0;
	let last = -1;
	db.aggregate('visit_tally', {
		start: 0,
		varargs: true,
		step(_, ...row) {
			const [day, visitor, hour, page, referrer, client, seconds, depth] = row as Row;
			// 编号每天都换，挨着的两行相同，就是同一天的同一个人。
			if (visitor !== last) person++;
			last = visitor;
			add(total, person);
			byDay[day] = (byDay[day] ?? 0) + 1;
			// 时区往西改过以后，刚才记下的可能已经是明天，算在今天、此刻这一格里。
			const cell = hourly
				? day > today
					? thisHour
					: Math.min(hour, thisHour)
				: Math.min(day, today) - from;
			add(cells[cell] as Tally, person);
			const item = pages.items[page] as Tally;
			add(item, person);
			if (seconds) item.seconds.push(seconds);
			if (depth >= finishedDepth) item.finished++;
			const source = referrers.items[referrer];
			if (source) add(source, person);
			const lost = pages.missing.get(page)?.from;
			lost?.set(referrer, (lost.get(referrer) ?? 0) + 1);
			byReferrer[referrer] = (byReferrer[referrer] ?? 0) + 1;
			byClient[client] = (byClient[client] ?? 0) + 1;
			return 0;
		},
	});
	// 所有名单在一趟里数完，几十万行也只扫一遍；写成聚合函数，是因为把行逐条取回来要慢一倍。
	// 数人数靠同一位访客的行挨着，所以只能顺着这个索引走。
	db.prepare(`SELECT visit_tally(day,visitor,hour,page,referrer,client,seconds,depth)
		FROM visits INDEXED BY visits_report WHERE day>=?`).get(from);

	const everyPage = [...pages.pages.values()];
	const missing = [...pages.missing.values()];
	const posts = everyPage.filter(({ page }) => page === 'post').map(({ item }) => item);
	const sum = (items: Tally[], key: 'views' | 'finished') =>
		items.reduce((n, item) => n + item[key], 0);
	const linkOf = db.prepare('SELECT link FROM visit_referrers WHERE id=?');
	const pathOf = db.prepare('SELECT path FROM visit_pages WHERE id=?');
	const links = (counts: [id: number, views: number][]) =>
		counts
			.map(([id, views]) => ({ id, views }))
			.filter(({ id, views }) => views && referrers.linked.has(id))
			.sort(byViews)
			.slice(0, lists.links)
			.map(({ id, views }) => ({ url: String(linkOf.get(id)?.link), views }));
	/** 往前挪这么多天、钟面上还是此刻的那个时刻。中间隔着夏令时切换时，不是正好几个 24 小时。 */
	function momentBefore() {
		const guess = time.getTime() - length * dayLength;
		return guess + (local - length * dayLength - siteTime(new Date(guess), timezone).local);
	}
	function clientsBy(key: 'device' | 'browser' | 'system') {
		const names = new Map<string, number>();
		for (const client of clients) {
			const name = String(client[key]);
			names.set(name, (names.get(name) ?? 0) + (byClient[Number(client.id)] ?? 0));
		}
		return [...names]
			.map(([name, views]) => ({ name, views }))
			.filter(({ views }) => views)
			.sort(byViews);
	}
	return {
		range,
		from: isoDay(from),
		to: isoDay(today),
		totals: {
			...traffic(total),
			seconds: median([...everyPage, ...missing].flatMap(({ item }) => item.seconds)),
			finished: share(sum(posts, 'finished'), sum(posts, 'views')),
		},
		previous: range === 'all' ? null : earlier(db, from - length, today - length, momentBefore()),
		series: series.map(({ at, item }) => ({ at, ...traffic(item) })),
		full: byDay.flatMap((views, day) => (views < maxDailyVisits ? [] : isoDay(day))),
		pages: top(everyPage, pagesListed).map(({ item, ...page }) => ({
			...page,
			...traffic(item),
			seconds: median(item.seconds),
			finished: page.page === 'post' ? share(item.finished, item.views) : null,
		})),
		sources: top(
			Array.from(referrers.sources, ([name, source]) => ({ name, ...source })),
			lists.items,
		).map(({ name, item, ids }) => ({
			name,
			kind: sourceKind(name),
			...traffic(item),
			links: links(ids.map((id) => [id, byReferrer[id] ?? 0])),
		})),
		devices: clientsBy('device'),
		browsers: clientsBy('browser'),
		systems: clientsBy('system'),
		missing: top(missing, lists.items).map(({ id, item, from }) => ({
			path: String(pathOf.get(id)?.path),
			views: item.views,
			links: links([...from]),
		})),
	};
}
type Row = [
	day: number,
	visitor: number,
	hour: number,
	page: number,
	referrer: number,
	client: number,
	seconds: number,
	depth: number,
];

/** 前一段。最后一天截到同一个钟点，免得拿没过完的今天去比整个昨天。 */
function earlier(db: DatabaseSync, from: number, to: number, until: number) {
	const row = db
		.prepare(`SELECT coalesce(sum(n),0) AS views,count(*) AS visitors FROM (
			SELECT count(*) AS n FROM visits INDEXED BY visits_report
			WHERE day BETWEEN :from AND :to AND (day<:to OR at<=:until) GROUP BY day,visitor)`)
		.get({ from, to, until });
	return { views: Number(row?.views), visitors: Number(row?.visitors) };
}
