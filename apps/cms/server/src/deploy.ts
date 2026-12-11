import type { DeployRecord, DeploySettings } from '@bakablog/contract';
import { type Documents, transaction } from './db.ts';
import type { Dependencies } from './deps.ts';
import { ApiError, invalid, report } from './errors.ts';

export function deployments(deps: Dependencies, store: Documents) {
	const { db } = deps;
	const settings = () => store.deploySettings.get('deploy');
	const readProgress = db.prepare('SELECT generation,published FROM deploy_progress WHERE id=1');
	function progress() {
		const row = readProgress.get();
		if (!row) throw new Error('缺少部署进度');
		return row;
	}
	const schedule =
		deps.schedule ??
		((action, delay) => {
			const timer = setTimeout(action, delay);
			return () => clearTimeout(timer);
		});
	const active = new Set<Promise<void>>();
	let cancel: (() => void) | undefined;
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
		const generation = Number(progress().generation);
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
			/* 上游异常可能包含完整地址，只保存固定结果。 */
		}
		const record = {
			id: deps.newId(),
			trigger,
			actor,
			ok,
			httpStatus,
			message: ok ? '钩子已接受请求' : '钩子请求失败',
			createdAt: deps.now().toISOString(),
		};
		return transaction(db, () => {
			store.deployRecords.insert(record.id, record);
			if (ok) db.prepare('UPDATE deploy_progress SET deployed=max(deployed,?)').run(generation);
			db.exec(
				'DELETE FROM deploy_records WHERE rowid NOT IN (SELECT rowid FROM deploy_records ORDER BY rowid DESC LIMIT 100)',
			);
			return record;
		});
	}
	let pendingActor: string | undefined;
	async function sendPending() {
		const actor = pendingActor;
		pendingActor = undefined;
		cancel = undefined;
		if (actor === undefined) return;
		const job = (async () => {
			const current = settings();
			if (current.autoDeploy && current.hookUrl) await trigger(actor, 'publish');
		})().catch((error) => report(deps, error, 'POST', '自动部署'));
		active.add(job);
		try {
			await job;
		} finally {
			active.delete(job);
		}
	}
	function enqueue(actor: string) {
		const current = settings();
		if (closing || !current.autoDeploy || !current.hookUrl) return;
		cancel?.();
		pendingActor = actor;
		cancel = schedule(sendPending, 1000);
	}
	return {
		settings,
		trigger,
		list: () => ({ items: store.deployRecords.list('ORDER BY rowid DESC') }),
		update(input: DeploySettings) {
			if (input.hookUrl) target(input.hookUrl);
			return store.deploySettings.update('deploy', input);
		},
		run<T>(actor: string, action: () => T, write = true) {
			let changed = false;
			const result = transaction(
				db,
				() => {
					const before = write && progress().published;
					const value = action();
					changed = write && progress().published !== before;
					return value;
				},
				write,
			);
			if (changed) {
				try {
					enqueue(actor);
				} catch (error) {
					report(deps, error, 'POST', '自动部署');
				}
			}
			return result;
		},
		async close() {
			closing = true;
			cancel?.();
			await sendPending();
			await Promise.all(active);
		},
	};
}
