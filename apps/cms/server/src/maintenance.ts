import { limits } from '@bakablog/contract';
import type { content } from './content.ts';
import type { deployments } from './deploy.ts';
import { type Dependencies, timer } from './deps.ts';
import { report } from './errors.ts';
import type { visits } from './visits.ts';

const day = 86400000;
export function maintenance(
	deps: Dependencies,
	cms: ReturnType<typeof content>,
	deploy: ReturnType<typeof deployments>,
	visitors: ReturnType<typeof visits>,
) {
	const { db } = deps;
	const schedule = deps.schedule ?? timer;
	let nextCleanup = 0,
		armed = Infinity;
	let cancel: (() => void) | undefined;
	function wake(time: number) {
		if (time >= armed) return;
		cancel?.();
		armed = time;
		cancel = schedule(
			async () => {
				armed = Infinity;
				run();
			},
			Math.max(0, time - deps.now().getTime()),
		);
	}
	function run() {
		const time = deps.now().getTime();
		const at = new Date(time).toISOString();
		let failed = false;
		let next = Infinity;
		// 每件事各自提交，一篇出错不拦住别的。出错的过一分钟再试。
		function attempt(subject: string, action: () => void) {
			try {
				action();
			} catch (error) {
				failed = true;
				report(deps, error, '定时任务', subject);
			}
		}
		if (time >= nextCleanup)
			attempt('清理过期内容', () => {
				const cutoff = new Date(time - limits.trashDays * day).toISOString();
				deploy.run('系统', () => {
					db.prepare('DELETE FROM submission_receipts WHERE received_at<=?').run(time - day);
					for (const { id } of db.prepare('SELECT id FROM posts WHERE deleted_at<=?').all(cutoff))
						cms.purge(String(id), '系统');
				});
				nextCleanup = time + day;
			});
		attempt('定时发布', () => {
			for (const { id, actor } of cms.duePosts(at))
				attempt(`定时发布 ${id}`, () =>
					deploy.run(actor, () => cms.publishDue(id, actor, at), true, 'schedule'),
				);
			next = cms.nextSchedule(at);
		});
		attempt('换掉访客的盐', () => {
			next = Math.min(next, time + visitors.expireSalt());
		});
		wake(Math.min(next, failed ? time + 60_000 : nextCleanup));
	}
	return { wake, run, close: () => cancel?.() };
}
