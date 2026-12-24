import type { DeployRecord, DeploySettingsUpdate } from '@bakablog/contract';
import { activity } from './activity.ts';
import { type Documents, transaction } from './db.ts';
import { type Dependencies, timer } from './deps.ts';
import { ApiError, checkVersion, invalid, report } from './errors.ts';

/** 自动请求没送到时，隔几分钟再试。 */
const retryMinutes = [1, 5, 30];

/** 过一会儿可能就好的失败：没连上、超时、限流、平台自己出错。地址写错之类的再试也没用。 */
const passing = (status: number | null) =>
	status === null || status === 408 || status === 429 || status >= 500;

/** 平台的回话与异常里可能带着完整的钩子地址，只按状态码给出固定的说法。 */
function refusal(status: number | null, retry: number | undefined, withToken: boolean) {
	const later = retry === undefined ? '' : `，${retry} 分钟后自动再试`;
	if (status === null) return later ? `没有连上平台${later}` : '没有连上平台，检查网络与钩子地址';
	if (!passing(status)) return `平台没有接受，钩子地址${withToken ? '或令牌' : ''}可能已经失效`;
	return `平台${status >= 500 ? '那边出了错' : '正忙'}${later || '，稍后再试'}`;
}

interface Request {
	actor: string;
	trigger: 'publish' | 'schedule';
	/** 排队时的公开进度。 */
	publication: number;
	/** 发之前先看这份进度是不是已经送达了，补发与重试才需要。 */
	recheck: boolean;
	/** 已经失败过几次。 */
	failures: number;
	cancel: () => void;
}

export function deployments(deps: Dependencies, store: Documents) {
	const { db } = deps;
	/** 有的平台要带令牌和参数才肯构建。它们由运维写在环境变量里，不进数据库，也就不进备份。 */
	const { hookToken, hookBody } = deps.config;
	const settings = () => store.deploySettings.get('deploy');
	const readProgress = db.prepare(
		'SELECT generation,published,delivered_publication,last_actor,last_trigger FROM deploy_progress WHERE id=1',
	);
	function progress() {
		const row = readProgress.get();
		if (!row) throw new Error('缺少部署进度');
		return row;
	}
	const schedule = deps.schedule ?? timer;
	const active = new Set<Promise<void>>();
	let closing = false;
	/** 停机后在途的请求最多再等五秒，没送到的重启后会补发。 */
	const stopping = new AbortController();
	function target(value: string) {
		const url = new URL(value);
		if (
			!['https:', ...(deps.config.production ? [] : ['http:'])].includes(url.protocol) ||
			url.username ||
			url.password ||
			url.hash ||
			!deps.config.hookOrigins?.includes(url.origin)
		)
			invalid('hookUrl', '需要使用运维允许的钩子来源');
		return url;
	}
	/** 发一次钩子并记下结果。failures 是这个自动请求已经失败的次数，手动触发不给。 */
	async function send(actor: string, trigger: DeployRecord['trigger'], failures?: number) {
		const { hookUrl } = settings();
		if (!hookUrl) throw new ApiError('conflict', '尚未配置部署钩子');
		let url: URL | null = null;
		try {
			url = target(hookUrl);
		} catch (error) {
			// 没人看着的自动请求，把原因留在部署记录里。
			if (failures === undefined) throw error;
		}
		const { generation, published } = progress();
		let httpStatus: number | null = null;
		let ok = false;
		if (url)
			try {
				const response = await deps.fetch(url, {
					method: 'POST',
					redirect: 'error',
					headers: {
						...(hookBody && { 'content-type': 'application/json' }),
						...(hookToken && { authorization: `Bearer ${hookToken}` }),
					},
					...(hookBody && { body: hookBody }),
					signal: AbortSignal.any([AbortSignal.timeout(10_000), stopping.signal]),
				});
				httpStatus = response.status;
				ok = response.ok;
				await response.body?.cancel();
			} catch {
				/* 没连上、超时、被转去别处都算没有结果。 */
			}
		const retry =
			!ok && url && !closing && failures !== undefined && passing(httpStatus)
				? retryMinutes[failures]
				: undefined;
		const record = {
			id: deps.newId(),
			trigger,
			actor,
			ok,
			httpStatus,
			message: ok
				? '平台已接受请求'
				: url
					? refusal(httpStatus, retry, Boolean(hookToken))
					: '钩子地址不在运维允许的来源里，没有发出',
			createdAt: deps.now().toISOString(),
		};
		transaction(db, () => {
			store.deployRecords.insert(record.id, record);
			activity(deps, 'deploy.trigger', actor, '前台部署', record.id);
			if (ok) {
				db.prepare('DELETE FROM pending_changes WHERE generation<=?').run(Number(generation));
				db.prepare(
					'UPDATE deploy_progress SET delivered_publication=max(delivered_publication,?) WHERE id=1',
				).run(Number(published));
			}
			db.exec(
				'DELETE FROM deploy_records WHERE rowid NOT IN (SELECT rowid FROM deploy_records ORDER BY rowid DESC LIMIT 100)',
			);
		});
		return { record, retry, published: Number(published) };
	}
	async function trigger(actor: string, trigger: DeployRecord['trigger']) {
		const { record, published } = await send(actor, trigger);
		// 刚改完就手动重建，已经包含了排着队的那次改动。定时发布的仍要发，部署记录才写得上是谁定的。
		const queued = pending.get(null);
		if (record.ok && queued && queued.publication <= published) {
			queued.cancel();
			pending.delete(null);
		}
		return record;
	}
	// 定时发布按设定人归并，避免同一秒里的普通编辑或另一位作者替换其部署署名。
	const pending = new Map<string | null, Request>();
	async function sendPending(key: string | null) {
		const request = pending.get(key);
		if (!request) return;
		pending.delete(key);
		const job = (async () => {
			const current = settings();
			if (!current.autoDeploy || !current.hookUrl) return;
			if (request.recheck && Number(progress().delivered_publication) >= request.publication)
				return;
			const { retry } = await send(request.actor, request.trigger, request.failures);
			// 等结果的时候又有了新的改动，新的那次会一并带上。
			if (retry === undefined || pending.has(key)) return;
			pending.set(key, {
				...request,
				recheck: true,
				failures: request.failures + 1,
				cancel: schedule(() => sendPending(key), retry * 60_000),
			});
		})().catch((error) => report(deps, error, 'POST', '自动部署'));
		active.add(job);
		try {
			await job;
		} finally {
			active.delete(job);
		}
	}
	function enqueue(actor: string, trigger: 'publish' | 'schedule', recheck = false) {
		const current = settings();
		if (closing || !current.autoDeploy || !current.hookUrl) return;
		const key = trigger === 'schedule' ? actor : null;
		pending.get(key)?.cancel();
		pending.set(key, {
			actor,
			trigger,
			publication: Number(progress().published),
			recheck,
			failures: 0,
			cancel: schedule(() => sendPending(key), 1000),
		});
	}
	const saved = progress();
	if (Number(saved.published) > Number(saved.delivered_publication))
		enqueue(
			String(saved.last_actor),
			saved.last_trigger === 'schedule' ? 'schedule' : 'publish',
			true,
		);
	return {
		settings,
		trigger,
		list: () => ({ items: store.deployRecords.list('ORDER BY rowid DESC') }),
		update({ expectedVersion, ...input }: DeploySettingsUpdate, author: string) {
			const old = settings();
			checkVersion(old, expectedVersion);
			if (input.hookUrl) target(input.hookUrl);
			if (old.autoDeploy === input.autoDeploy && old.hookUrl === input.hookUrl) return old;
			activity(deps, 'settings.update', author, '部署设置');
			return store.deploySettings.update('deploy', { ...input, version: old.version + 1 });
		},
		run<T>(
			actor: string,
			action: () => T,
			write = true,
			trigger: 'publish' | 'schedule' = 'publish',
		) {
			let changed = false;
			const result = transaction(
				db,
				() => {
					const before = write && progress().published;
					const value = action();
					changed = write && progress().published !== before;
					if (changed)
						db.prepare('UPDATE deploy_progress SET last_actor=?,last_trigger=? WHERE id=1').run(
							actor,
							trigger,
						);
					return value;
				},
				write,
			);
			if (changed) {
				try {
					enqueue(actor, trigger);
				} catch (error) {
					report(deps, error, 'POST', '自动部署');
				}
			}
			return result;
		},
		async close() {
			closing = true;
			const cancel = schedule(async () => stopping.abort(), 5000);
			for (const [key, batch] of pending) {
				batch.cancel();
				await sendPending(key);
			}
			await Promise.all(active);
			cancel();
		},
	};
}
