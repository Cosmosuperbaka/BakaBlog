import type { Activity, DeployRecord, StatsResponse } from '@bakablog/contract';
import { ApiError, type Client } from './api.ts';
import { pendingCount } from './comments.svelte.ts';
import { Collection, PagedList, type Schedule, schedule, Task } from './state.svelte.ts';

export function dashboard(api: Client, badge = pendingCount(api)) {
	const task = new Task();
	let stats = $state.raw<StatsResponse | null>(null);
	let activity = $state.raw<Activity[]>([]);
	let deploys = $state.raw<DeployRecord[]>([]);
	return {
		task,
		badge,
		get stats() {
			return stats;
		},
		get activity() {
			return activity;
		},
		get deploys() {
			return deploys;
		},
		load: () =>
			task.run(async () => {
				const [counts, recent, records] = await Promise.all([
					api.stats(),
					api.activityList({ limit: 5 }),
					api.deployList(),
					badge.task.busy ? undefined : badge.load(),
				]);
				stats = counts;
				activity = recent.items;
				deploys = records.items.slice(0, 5);
			}),
	};
}

export function deployments(api: Client, later: Schedule = schedule) {
	const list = new Collection(api.deployList);
	const status = new Task();
	let stats = $state.raw<StatsResponse | null>(null);
	let hooked = $state<boolean | null>(null);
	const action = new Task();
	let last = $state.raw<DeployRecord | null>(null);
	let cancel: (() => void) | undefined;
	let active = false;
	function refresh() {
		cancel = later(async () => {
			await list.load();
			if (active) refresh();
		}, 2000);
	}
	function dispose() {
		active = false;
		cancel?.();
	}
	return {
		list,
		action,
		dispose,
		get stats() {
			return stats;
		},
		get hooked() {
			return hooked;
		},
		// 状态与部署记录独立读取，任一状态请求失败都回到未知状态。
		loadStatus: () =>
			status.latest(
				() => Promise.all([api.stats(), api.deploySettingsGet()]).catch(() => null),
				(result) => {
					stats = result?.[0] ?? null;
					hooked = result ? !!result[1].hookUrl : null;
				},
			),
		get last() {
			return last;
		},
		trigger: () =>
			action.run(async () => {
				active = true;
				last = null;
				refresh();
				try {
					last = await api.deployTrigger();
				} finally {
					const reload = active;
					dispose();
					if (reload) await list.load();
				}
			}),
	};
}

export function activityLog(api: Client) {
	let loaded = false;
	return new PagedList(async (query?: Parameters<Client['activityList']>[0]) => {
		try {
			const page = await api.activityList(query);
			loaded = true;
			return page;
		} catch (error) {
			if (!loaded) throw error;
			const reason = error instanceof ApiError ? error : new ApiError(0, 'internal', String(error));
			throw new ApiError(
				reason.status,
				reason.code,
				`${reason.message}。列表仍显示上次成功查询的结果`,
				reason.fields,
			);
		}
	}, 50);
}

function downloadZip(blob: Blob) {
	const link = document.createElement('a');
	link.href = URL.createObjectURL(blob);
	link.download = `bakablog-${new Date().toISOString().slice(0, 10)}.zip`;
	link.click();
	schedule(() => URL.revokeObjectURL(link.href), 1000);
}

export function backup(api: Client, download = downloadZip) {
	const task = new Task();
	return {
		task,
		download: () =>
			task.run(async () => {
				download(await api.backupDownload());
			}),
	};
}
