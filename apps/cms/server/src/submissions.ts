import { createHmac } from 'node:crypto';
import { sourceRange } from './client-address.ts';
import type { Dependencies } from './deps.ts';
import { ApiError } from './errors.ts';

const tenMinutes = 600_000;
const day = 86_400_000;
/** 同一大段 IPv6 里各来源合起来，最多是单个来源的几倍。 */
const blockFactor = 4;

export function submissions(deps: Dependencies) {
	const { config, db } = deps;
	const shortLimit = config.commentLimit10m ?? 3;
	const dailyLimit = config.commentLimitDay ?? 20;
	const pendingLimit = config.commentPendingLimit ?? 500;
	const hops = config.trustedProxyHops ?? 0;
	if (
		![shortLimit, dailyLimit, pendingLimit].every((n) => Number.isSafeInteger(n) && n > 0) ||
		!Number.isSafeInteger(hops) ||
		hops < 0
	)
		throw new Error('投稿配额须为正整数，代理层数须为非负整数');
	if (config.readerOrigin) {
		const origin = new URL(config.readerOrigin);
		if (
			origin.origin !== config.readerOrigin ||
			!['http:', 'https:'].includes(origin.protocol) ||
			(config.production && origin.protocol !== 'https:')
		)
			throw new Error('读者来源须为精确的站点来源，生产要求 HTTPS');
		if (!/^[0-9a-f]{64}$/i.test(config.commentHashKey ?? ''))
			throw new Error('请配置独立的 32 字节投稿散列密钥');
	}
	const key = Buffer.from(config.commentHashKey ?? '', 'hex');
	const digest = (purpose: string, value: string) =>
		createHmac('sha256', key).update(purpose).update('\0').update(value).digest('hex');

	// 与业务入库共用写事务。留言保留原有散列用途，避免升级后重置仍在窗口内的额度。
	return function receive(
		kind: 'comment' | 'friend',
		address: string,
		fields: (string | null)[],
		pending: () => number,
		save: (id: string, createdAt: string, source: string) => void,
	) {
		const { household, block } = sourceRange(address);
		const purpose = (name: string) => (kind === 'comment' ? name : `friend-${name}`);
		const source = digest(purpose('source'), household);
		const network = block && digest(purpose('network'), block);
		const fingerprint = digest(purpose('submission'), JSON.stringify(fields));
		const now = deps.now();
		const t = now.getTime();
		const usage = db
			.prepare(`SELECT count(*) AS block_daily,
				count(*) FILTER (WHERE received_at>:recent) AS block_recent,
				count(*) FILTER (WHERE source_hash=:source) AS daily,
				count(*) FILTER (WHERE source_hash=:source AND received_at>:recent) AS recent,
				count(*) FILTER (
					WHERE source_hash=:source AND received_at>:recent AND fingerprint=:fingerprint
				) AS duplicate
				FROM submission_receipts
				WHERE (source_hash=:source OR network_hash=:network) AND received_at>:day`)
			.get({ source, network, fingerprint, recent: t - tenMinutes, day: t - day });
		if (Number(usage?.duplicate)) return;
		if (
			Number(usage?.recent) >= shortLimit ||
			Number(usage?.daily) >= dailyLimit ||
			Number(usage?.block_recent) >= shortLimit * blockFactor ||
			Number(usage?.block_daily) >= dailyLimit * blockFactor
		)
			throw new ApiError('rate_limited', '这个来源提交得太频繁，请稍后再试');

		if (pending() >= pendingLimit)
			throw new ApiError('rate_limited', '待审核投稿已满，请等站主审核后再来');
		save(deps.newId(), now.toISOString(), source);
		db.prepare(
			'INSERT INTO submission_receipts(source_hash,network_hash,fingerprint,received_at) VALUES(?,?,?,?)',
		).run(source, network, fingerprint, t);
	};
}
export type Receive = ReturnType<typeof submissions>;
