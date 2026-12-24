import { createHmac } from 'node:crypto';
import type { SQLInputValue } from 'node:sqlite';
import type { VisitProgress, VisitRange, VisitStart } from '@bakablog/contract';
import type { Context } from 'hono';
import type { authentication } from './auth.ts';
import { household } from './client-address.ts';
import type { content } from './content.ts';
import { type Documents, transaction } from './db.ts';
import type { Dependencies } from './deps.ts';
import { siteTime } from './site-time.ts';
import { describeAgent, describeSource, deviceName, isRobot } from './visit-names.ts';
import { visitReport } from './visit-report.ts';

const tenMinutes = 600_000;
const oneDay = 86_400_000;
/** 同一来源十分钟里最多记几次，一天合起来最多记几行。不防存心伪造，只不让人把磁盘写满。 */
const sourceLimit = 100;
const dailyLimit = 20_000;

export function visits(
	deps: Dependencies,
	store: Documents,
	auth: ReturnType<typeof authentication>,
	cms: ReturnType<typeof content>,
) {
	const { db, now, randomBytes, config } = deps;

	/** 最近十分钟里记下的，按先后排；个数由每天的总数封顶。只在内存里，不落库。 */
	const recent: { source: string; at: number }[] = [];
	const counts = new Map<string, number>();
	function crowded(source: string, time: number) {
		for (let first = recent[0]; first && first.at <= time - tenMinutes; first = recent[0]) {
			recent.shift();
			const left = (counts.get(first.source) ?? 0) - 1;
			if (left > 0) counts.set(first.source, left);
			else counts.delete(first.source);
		}
		return (counts.get(source) ?? 0) >= sourceLimit;
	}

	/**
	 * 当天的盐，换了一天就换掉。只在内存里，从来不写进磁盘：过了当天，连服务端自己
	 * 也没法把访客编号对回来源地址。重启会换一份盐，当天来过的人再来就另算一位。
	 */
	let today: { day: number; salt: Buffer } = { day: Number.NaN, salt: Buffer.alloc(0) };

	/** 小表里的编号，还没有这一条就添上。 */
	function entry(table: string, values: Record<string, SQLInputValue>) {
		const names = Object.keys(values);
		const row = db
			.prepare(`SELECT id FROM ${table} WHERE ${names.map((name) => `${name} IS ?`).join(' AND ')}`)
			.get(...Object.values(values));
		if (row) return Number(row.id);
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
			const postId = page.kind === 'post' ? cms.publicPostId(page.slug) : null;
			if (page.kind === 'post' && !postId) return;
			const time = now();
			const at = time.getTime();
			const source = household(c, config.trustedProxyHops ?? 0);
			if (crowded(source, at)) return;
			const { day, hour } = siteTime(time, site.timezone);
			if (today.day !== day) today = { day, salt: randomBytes(32) };
			transaction(db, () => {
				if (db.prepare('SELECT 1 FROM visits WHERE id=?').get(id)) return;
				const count = db.prepare('SELECT count(*) AS n FROM visits WHERE day=?').get(day);
				if (Number(count?.n) >= dailyLimit) return;
				// 取摘要的前 48 位，JavaScript 的整数装得下，一天里也撞不上。
				const visitor = createHmac('sha256', today.salt)
					.update(`${source}\0${agent}`)
					.digest()
					.readUIntBE(0, 6);
				const path =
					page.kind === 'missing'
						? page.path.replace(/[\p{Cc}\p{Bidi_Control}]/gu, '\uFFFD').toWellFormed()
						: null;
				db.prepare(`INSERT INTO visits(id,day,hour,at,visitor,page,referrer,client)
					VALUES(?,?,?,?,?,?,?,?)`).run(
					id,
					day,
					hour,
					at,
					visitor,
					entry('visit_pages', { post_id: postId, page: page.kind, path }),
					entry('visit_referrers', describeSource(referrer, agent, config.readerOrigin ?? '')),
					entry('visit_clients', { device: deviceName[device], ...describeAgent(agent, device) }),
				);
				recent.push({ source, at });
				counts.set(source, (counts.get(source) ?? 0) + 1);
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
				since: now().getTime() - oneDay,
			});
		},
		report: (range: VisitRange) => visitReport(deps, store, range),
	};
}
