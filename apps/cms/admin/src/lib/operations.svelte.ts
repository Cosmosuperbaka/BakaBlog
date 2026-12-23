import type { DeployRecord, StatsResponse } from '@bakablog/contract';
import { ApiError, type Client } from './api.ts';
import { Collection, PagedList, type Schedule, schedule, Task } from './state.svelte.ts';

/**
 * 后台各处共用的概况：侧栏的计数、待审数与未同步改动数都读它。
 * 登录后、回到页面时与每次改动公开内容之后刷新。
 */
export function overview(api: Client) {
	const task = new Task();
	let stats = $state.raw<StatsResponse | null>(null);
	return {
		task,
		get stats() {
			return stats;
		},
		load: () =>
			task.latest(api.stats, (value) => {
				stats = value;
			}),
	};
}
export type Overview = ReturnType<typeof overview>;

export function deployments(api: Client, summary: Overview, later: Schedule = schedule) {
	const list = new Collection(api.deployList);
	const status = new Task();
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
		get hooked() {
			return hooked;
		},
		// 部署钩子读不到时回到未知状态，不当成没配置。
		loadStatus: () =>
			status.latest(
				() => api.deploySettingsGet().catch(() => null),
				(result) => {
					hooked = result ? !!result.hookUrl : null;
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
					if (reload) await Promise.all([list.load(), summary.load()]);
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
	let missing = $state(0);
	return {
		task,
		/** 上一次下载的备份里缺了几个媒体文件。 */
		get missing() {
			return missing;
		},
		download: () =>
			task.run(async () => {
				const archive = await api.backupDownload();
				missing = archive.missing;
				download(archive.file);
			}),
	};
}
