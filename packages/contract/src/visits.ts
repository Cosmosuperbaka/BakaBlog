import { z } from 'zod';
import { idSchema, slugSchema } from './entities.ts';

/**
 * 访问统计。一次打开页面记一行，不认人：不用 Cookie，不存来源地址与浏览器标识。
 * 「访客」按天算，同一天里同一个人只算一个，隔天再来认不出是同一个人。
 */

/** 前台固定的几页；文章与找不到的地址另带自己的参数。 */
const fixedPages = ['home', 'posts', 'friends', 'about', 'search', 'credits'] as const;

export const visitPageSchema = z.discriminatedUnion('kind', [
	z.strictObject({ kind: z.enum(fixedPages) }),
	z.strictObject({ kind: z.literal('post'), slug: slugSchema }),
	z.strictObject({
		kind: z.literal('missing'),
		/** 读者要找的地址，解码后的路径，太长时由页面截断。 */
		path: z.string().startsWith('/').max(300),
	}),
]);
export type VisitPage = z.infer<typeof visitPageSchema>;

export const visitDeviceSchema = z.enum(['phone', 'tablet', 'desktop']);
export type VisitDevice = z.infer<typeof visitDeviceSchema>;

export const visitStartSchema = z.strictObject({
	/** 页面自己生成，后面报进度时用它认出是哪一次；重复送到只记一次。 */
	id: z.uuid(),
	page: visitPageSchema,
	/** 引荐页的网址，不带查询串与片段；没有就是空串。 */
	referrer: z.string().max(500),
	device: visitDeviceSchema,
});
export type VisitStart = z.infer<typeof visitStartSchema>;

/** 一次打开最多记这么多秒。 */
export const maxVisitSeconds = 3 * 60 * 60;
/** 全站一天最多记这么多次，满了以后来的不记，免得有人把磁盘写满。 */
export const maxDailyVisits = 20_000;

/** 到此刻为止的累计值，不是增量：送丢一次、重复送到都不影响结果。 */
export const visitProgressSchema = z.strictObject({
	/** 真正在看的秒数。 */
	seconds: z.int().min(0).max(maxVisitSeconds),
	/** 正文读到百分之几；没有正文的页面恒为 0。 */
	depth: z.int().min(0).max(100),
});
export type VisitProgress = z.infer<typeof visitProgressSchema>;

/** week 与 month 是连今天在内的 7 天与 30 天，year 是连这个月在内的 12 个整月。 */
export const visitRangeSchema = z.enum(['today', 'week', 'month', 'year', 'all']);
export type VisitRange = z.infer<typeof visitRangeSchema>;
export const visitReportQuerySchema = z.strictObject({ range: visitRangeSchema.default('week') });

const count = z.int().min(0);
const traffic = {
	/** 打开了几次。 */
	views: count,
	/** 有几位访客。 */
	visitors: count,
};
const reading = {
	/** 停留的中位数，单位秒，只算停留大于 0 的；一次都没有时为 null。平均数会被忘了关的标签页带偏。 */
	seconds: z.number().min(0).nullable(),
	/** 读到底的占打开次数的几成，0 到 1；只有文章才算，没有打开过文章时为 null。 */
	finished: z.number().min(0).max(1).nullable(),
};
/** 从多到少的一份名单里的一项。 */
const tally = z.strictObject({ name: z.string(), views: count });
/** 指过来的网址；查询串与片段没有记。 */
const link = z.strictObject({ url: z.string(), views: count });

export const visitReportSchema = z.strictObject({
	range: visitRangeSchema,
	/** 起止日期，按站点时区，两头都算。 */
	from: z.iso.date(),
	to: z.iso.date(),
	/** 最早的一条记录在哪一天；从来没有人来过时为 null。 */
	since: z.iso.date().nullable(),
	totals: z.strictObject({
		...traffic,
		...reading,
		/** 在站内互相点开的有几次，这些不在 sources 里。 */
		inside: count,
		/** 打开的地址找不到的有几次，这些不在 pages 里。 */
		missing: count,
	}),
	/**
	 * 往前挪同样长的一段，截到同一个钟点。all 没有前一段；那一段还没有统计满时也不给，
	 * 拿不完整的去比，流量平稳也会像是涨了好几倍。
	 */
	previous: z.strictObject(traffic).nullable(),
	/**
	 * 走势。at 写到这一格的精度：today 每小时一格（2026-12-25T08），week 与 month 每天一格（2026-12-25），
	 * year 与 all 每月一格（2026-12）。没人来的格子也在，值是 0；今天只到此刻这一小时。
	 */
	series: z.array(
		z.strictObject({
			at: z.string(),
			...traffic,
			/** 这一格里发布的文章的题名，撤回与删掉的不算。 */
			posts: z.array(z.string()),
		}),
	),
	/** 记满了的日子，那天后来的都没有记，数字偏少。 */
	full: z.array(z.iso.date()),
	/** 打开最多的 100 个页面，不含找不到的地址，那些在 missing 里。 */
	pages: z.array(
		z.strictObject({
			page: z.enum([...fixedPages, 'post']),
			/** 文章是它现在的题名。已删除的文章（含回收站里的）合成一项。 */
			title: z.string(),
			/** 只有还在的文章才有。 */
			postId: idSchema.nullable(),
			...traffic,
			...reading,
			/** 从站外哪里来，最多的 10 个。 */
			sources: z.array(tally),
			/** 从站内别的页面点开的有几次，不在 sources 里。 */
			inside: count,
		}),
	),
	/** 从站外来的 100 个最多的来源；站内互相点开的不算。 */
	sources: z.array(
		z.strictObject({
			/** 常见网站与应用的名字，其余用域名。 */
			name: z.string(),
			/** direct 直接打开，search 搜索引擎，social 社区与应用，site 其他网站。 */
			kind: z.enum(['direct', 'search', 'social', 'site']),
			...traffic,
			links: z.array(link),
		}),
	),
	devices: z.array(tally),
	browsers: z.array(tally),
	systems: z.array(tally),
	/** 找不到的 100 个最多的地址，links 是从哪些页面点过去的，含站内的。 */
	missing: z.array(z.strictObject({ path: z.string(), views: count, links: z.array(link) })),
});
export type VisitReport = z.infer<typeof visitReportSchema>;

/** 删掉哪几天的记录，按站点时区，两头都算。删了找不回来。 */
export const visitClearQuerySchema = z
	.strictObject({ from: z.iso.date(), to: z.iso.date() })
	.refine(({ from, to }) => from <= to, { path: ['to'], error: '结束日期不能早于开始日期' });
export type VisitClearQuery = z.infer<typeof visitClearQuerySchema>;
export const visitClearedSchema = z.strictObject({
	/** 删了几次打开。 */
	removed: count,
});
export type VisitCleared = z.infer<typeof visitClearedSchema>;
