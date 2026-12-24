import { createHmac } from 'node:crypto';
import type { SQLInputValue } from 'node:sqlite';
import {
	maxDailyVisits,
	type VisitClearQuery,
	type VisitProgress,
	type VisitRange,
	type VisitStart,
} from '@bakablog/contract';
import type { Context } from 'hono';
import { activity } from './activity.ts';
import type { authentication } from './auth.ts';
import { sourceOf } from './client-address.ts';
import type { content } from './content.ts';
import { type Documents, transaction } from './db.ts';
import type { Dependencies } from './deps.ts';
import { dayLength, dayOf, siteTime } from './site-time.ts';
import {
	describeAgent,
	describeSource,
	deviceName,
	elsewhere,
	isNamed,
	isRobot,
} from './visit-names.ts';
import { type ReportLists, visitReport } from './visit-report.ts';

// 几道上限都不防存心伪造，只不让人把磁盘写满，也不让一个人占光全站当天的名额。
const tenMinutes = 600_000;
/** 十分钟里最多记几次：先按一户算，再按一个人要得到的一整段 IPv6 合起来算。 */
const sourceLimits = [100, 300];
/** 找不到的地址与引荐网址是外人写的字，一天里各自最多添这么多条新的。 */
const strangeLimit = 500;

export function visits(
	deps: Dependencies,
	store: Documents,
	auth: ReturnType<typeof authentication>,
	cms: ReturnType<typeof content>,
) {
	const { db, now, randomBytes, config } = deps;

	/** 最近十分钟里记下的，按先后排；个数由每天的总数封顶。只在内存里，不落库。 */
	const recent: { sources: string[]; at: number }[] = [];
	const counts = new Map<string, number>();
	const countOf = (source: string) => counts.get(source) ?? 0;
	function crowded(sources: string[], time: number) {
		for (let first = recent[0]; first && first.at <= time - tenMinutes; first = recent[0]) {
			recent.shift();
			for (const source of first.sources) {
				const left = countOf(source) - 1;
				if (left) counts.set(source, left);
				else counts.delete(source);
			}
		}
		return sources.some((source, i) => countOf(source) >= Number(sourceLimits[i]));
	}

	/**
	 * 只管一天的几样，换了一天就全部换掉。盐只在内存里，从来不写进磁盘：过了当天，
	 * 连服务端自己也没法把访客编号对回来源地址。重启会换一份盐，当天来过的人再来就另算一位。
	 */
	let today: { day: number; salt: Buffer; added: Map<string, number> } = {
		day: Number.NaN,
		salt: Buffer.alloc(0),
		added: new Map(),
	};

	/** 小表里的编号，还没有这一条就添上。 */
	const entry = (table: string, values: Record<string, SQLInputValue>) =>
		find(table, values) ?? insert(table, values);
	/** 同上，但里面有外人写的字：当天添满了就不再添。 */
	function strangeEntry(table: string, values: Record<string, SQLInputValue>) {
		const added = today.added.get(table) ?? 0;
		const id = find(table, values);
		if (id !== undefined || added >= strangeLimit) return id;
		today.added.set(table, added + 1);
		return insert(table, values);
	}
	function find(table: string, values: Record<string, SQLInputValue>) {
		const same = Object.keys(values).map((name) => `${name} IS ?`);
		const row = db
			.prepare(`SELECT id FROM ${table} WHERE ${same.join(' AND ')}`)
			.get(...Object.values(values));
		return row && Number(row.id);
	}
	function insert(table: string, values: Record<string, SQLInputValue>) {
		const names = Object.keys(values);
		const { lastInsertRowid } = db
			.prepare(`INSERT INTO ${table}(${names}) VALUES(${names.map(() => '?')})`)
			.run(...Object.values(values));
		return Number(lastInsertRowid);
	}

	return {
		/** 该记的才记，不该记的不声不响：读者那边没有人在等结果。 */
		start(c: Context, { id, page, referrer, device }: VisitStart) {
			const site = store.settings.get('site');
			const agent = c.req.header('User-Agent') ?? '';
			if (
				!site.analytics ||
				isRobot(agent) ||
				// 浏览器提前取来的页面，读者还没打开。
				/prefetch/i.test(c.req.header('Sec-Purpose') ?? '') ||
				auth.isOwner(c)
			)
				return;
			const time = now();
			const at = time.getTime();
			const { household, network } = sourceOf(c, config.trustedProxyHops ?? 0);
			const sources = network ? [household, network] : [household];
			if (crowded(sources, at)) return;
			const postId = page.kind === 'post' ? cms.publicPostId(page.slug) : null;
			if (page.kind === 'post' && !postId) return;
			const { day, hour } = siteTime(time, site.timezone);
			if (today.day !== day) today = { day, salt: randomBytes(32), added: new Map() };
			// 取摘要的前 48 位，JavaScript 的整数装得下，一天里也撞不上。
			const visitor = createHmac('sha256', today.salt)
				.update(`${household}\0${agent}`)
				.digest()
				.readUIntBE(0, 6);
			transaction(db, () => {
				if (db.prepare('SELECT 1 FROM visits WHERE id=?').get(id)) return;
				const count = db.prepare('SELECT count(*) AS n FROM visits WHERE day=?').get(day);
				if (Number(count?.n) >= maxDailyVisits) return;
				const opened =
					page.kind === 'missing'
						? strangeEntry('visit_pages', {
								post_id: null,
								page: page.kind,
								path: page.path.replace(/[\p{Cc}\p{Bidi_Control}]/gu, '\uFFFD').toWellFormed(),
							})
						: entry('visit_pages', { post_id: postId, page: page.kind, path: null });
				if (!opened) return;
				const from = describeSource(referrer, agent, config.readerOrigin ?? '');
				const source = isNamed(from.source) ? from.source : elsewhere;
				db.prepare(`INSERT INTO visits(id,day,hour,at,visitor,page,referrer,client)
					VALUES(?,?,?,?,?,?,?,?)`).run(
					id,
					day,
					hour,
					at,
					visitor,
					opened,
					strangeEntry('visit_referrers', from) ?? entry('visit_referrers', { source, link: null }),
					entry('visit_clients', { device: deviceName[device], ...describeAgent(agent, device) }),
				);
				recent.push({ sources, at });
				for (const source of sources) counts.set(source, countOf(source) + 1);
			});
		},
		/** 送来的是累计值，先后到达的次序不保证，所以只增不减。过了一天的不再认。 */
		progress(id: string, { seconds, depth }: VisitProgress) {
			if (!store.settings.get('site').analytics) return;
			db.prepare(`UPDATE visits SET seconds=max(seconds,:seconds),depth=max(depth,:depth)
				WHERE id=:id AND at>:since AND (seconds<:seconds OR depth<:depth)`).run({
				id,
				seconds,
				depth,
				since: now().getTime() - dayLength,
			});
		},
		report: (range: VisitRange, lists?: ReportLists) => visitReport(deps, store, range, lists),
		/** 删掉这几天的记录，连同再没有人用着的页面、来路与设备。 */
		clear({ from, to }: VisitClearQuery, actor: string) {
			const { changes } = db
				.prepare('DELETE FROM visits WHERE day BETWEEN ? AND ?')
				.run(dayOf(from), dayOf(to));
			for (const [table, column] of [
				['visit_pages', 'page'],
				['visit_referrers', 'referrer'],
				['visit_clients', 'client'],
			])
				db.exec(`DELETE FROM ${table} WHERE id NOT IN (SELECT ${column} FROM visits)`);
			if (changes) activity(deps, 'visits.clear', actor, from === to ? from : `${from} 至 ${to}`);
			return { removed: Number(changes) };
		},
	};
}
