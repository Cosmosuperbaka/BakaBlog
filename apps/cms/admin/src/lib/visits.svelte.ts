import type { VisitClearQuery, VisitRange, VisitReport } from '@bakablog/contract';
import type { Client } from './api.ts';
import { Task } from './state.svelte.ts';

/** 访问报表。换一段时间时先留着上一份，新的到了才换下来。 */
export function visits(api: Client, first: VisitRange) {
	const task = new Task();
	const clearing = new Task();
	let range = $state(first);
	let report = $state.raw<VisitReport | null>(null);
	let counting = $state<boolean | null>(null);
	function load() {
		return task.latest(
			() =>
				Promise.all([
					api.visitReport({ range }),
					// 只用来说明为什么没有数字，读不到就当不知道，不挡着报表。
					api.siteSettingsGet().then(
						({ analytics }) => analytics,
						() => null,
					),
				]),
			([next, analytics]) => {
				report = next;
				counting = analytics;
			},
		);
	}
	return {
		task,
		load,
		clearing,
		/** 删掉这几天的记录，返回删了几次；没删成是 null。 */
		async clear(days: VisitClearQuery) {
			let gone: number | null = null;
			await clearing.run(async () => {
				gone = (await api.visitClear(days)).removed;
			});
			if (gone !== null) void load();
			return gone;
		},
		/** 想看哪一段；读到之前 report 还是上一段的。 */
		get range() {
			return range;
		},
		get report() {
			return report;
		},
		/** 站点设置里的开关，还不知道时是 null。 */
		get counting() {
			return counting;
		},
		pick(next: VisitRange) {
			range = next;
			return load();
		},
	};
}
