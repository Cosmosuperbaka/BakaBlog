import { createHmac } from 'node:crypto';
import type { Dependencies } from './deps.ts';
import { ApiError } from './errors.ts';

const tenMinutes = 600_000;
const day = 86_400_000;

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
		const source = digest(kind === 'comment' ? 'source' : 'friend-source', address);
		const fingerprint = digest(
			kind === 'comment' ? 'submission' : 'friend-submission',
			JSON.stringify(fields),
		);
		const now = deps.now();
		const t = now.getTime();
		const usage = db
			.prepare(`SELECT count(*) AS daily,
				count(*) FILTER (WHERE received_at>?) AS recent,
				count(*) FILTER (WHERE received_at>? AND fingerprint=?) AS duplicate
				FROM submission_receipts WHERE source_hash=? AND received_at>?`)
			.get(t - tenMinutes, t - tenMinutes, fingerprint, source, t - day);
		if (Number(usage?.duplicate)) return;
		if (Number(usage?.recent) >= shortLimit || Number(usage?.daily) >= dailyLimit)
			throw new ApiError('rate_limited', '这个来源提交得太频繁，请稍后再试');

		if (pending() >= pendingLimit)
			throw new ApiError('rate_limited', '待审核投稿已满，请等站主审核后再来');
		save(deps.newId(), now.toISOString(), source);
		db.prepare(
			'INSERT INTO submission_receipts(source_hash,fingerprint,received_at) VALUES(?,?,?)',
		).run(source, fingerprint, t);
	};
}
export type Receive = ReturnType<typeof submissions>;
