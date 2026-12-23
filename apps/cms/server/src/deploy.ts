import type { DeployRecord, DeploySettings } from '@bakablog/contract';
import { activity } from './activity.ts';
import { type Documents, transaction } from './db.ts';
import { type Dependencies, timer } from './deps.ts';
import { ApiError, invalid, report } from './errors.ts';

/** 平台的回话与异常里可能带着完整的钩子地址，只按状态码给出固定的说法。 */
function refusal(status: number | null) {
	if (status === null) return '没有连上平台，检查网络与钩子地址';
	return status >= 500 ? '平台那边出了错，稍后再试' : '平台没有接受，钩子地址可能已经失效';
}

export function deployments(deps: Dependencies, store: Documents) {
	const { db } = deps;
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
	async function trigger(actor: string, trigger: DeployRecord['trigger']) {
		const { hookUrl } = settings();
		if (!hookUrl) throw new ApiError('conflict', '尚未配置部署钩子');
		const url = target(hookUrl);
		const { generation, published } = progress();
		let httpStatus: number | null = null;
		let ok = false;
		try {
			const response = await deps.fetch(url, {
				method: 'POST',
				redirect: 'error',
				signal: AbortSignal.timeout(10000),
			});
			httpStatus = response.status;
			ok = response.ok;
			await response.body?.cancel();
		} catch {
			/* 没连上、超时、被转去别处都算没有结果。 */
		}
		const record = {
			id: deps.newId(),
			trigger,
			actor,
			ok,
			httpStatus,
			message: ok ? '平台已接受请求' : refusal(httpStatus),
			createdAt: deps.now().toISOString(),
		};
		return transaction(db, () => {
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
			return record;
		});
	}
	// 定时发布按设定人归并，避免同一秒里的普通编辑或另一位作者替换其部署署名。
	const pending = new Map<
		string | null,
		{
			actor: string;
			trigger: 'publish' | 'schedule';
			recoveryPublication: number | undefined;
			cancel: () => void;
		}
	>();
	async function sendPending(key: string | null) {
		const request = pending.get(key);
		if (!request) return;
		pending.delete(key);
		const job = (async () => {
			const current = settings();
			if (!current.autoDeploy || !current.hookUrl) return;
			if (
				request.recoveryPublication !== undefined &&
				Number(progress().delivered_publication) >= request.recoveryPublication
			)
				return;
			await trigger(request.actor, request.trigger);
		})().catch((error) => report(deps, error, 'POST', '自动部署'));
		active.add(job);
		try {
			await job;
		} finally {
			active.delete(job);
		}
	}
	function enqueue(actor: string, trigger: 'publish' | 'schedule', recoveryPublication?: number) {
		const current = settings();
		if (closing || !current.autoDeploy || !current.hookUrl) return;
		const key = trigger === 'schedule' ? actor : null;
		pending.get(key)?.cancel();
		pending.set(key, {
			actor,
			trigger,
			recoveryPublication,
			cancel: schedule(() => sendPending(key), 1000),
		});
	}
	const saved = progress();
	if (Number(saved.published) > Number(saved.delivered_publication))
		enqueue(
			String(saved.last_actor),
			saved.last_trigger === 'schedule' ? 'schedule' : 'publish',
			Number(saved.published),
		);
	return {
		settings,
		trigger,
		list: () => ({ items: store.deployRecords.list('ORDER BY rowid DESC') }),
		update(input: DeploySettings, author: string) {
			if (input.hookUrl) target(input.hookUrl);
			const old = settings();
			if (old.autoDeploy === input.autoDeploy && old.hookUrl === input.hookUrl) return old;
			activity(deps, 'settings.update', author, '部署设置');
			return store.deploySettings.update('deploy', input);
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
			for (const [key, batch] of pending) {
				batch.cancel();
				await sendPending(key);
			}
			await Promise.all(active);
		},
	};
}
