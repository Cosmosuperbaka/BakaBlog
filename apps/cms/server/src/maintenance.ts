import type { content } from './content.ts';
import type { deployments } from './deploy.ts';
import { type Dependencies, timer } from './deps.ts';
import { report } from './errors.ts';

const day = 86400000;
export function maintenance(
	deps: Dependencies,
	cms: ReturnType<typeof content>,
	deploy: ReturnType<typeof deployments>,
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
		try {
			if (time >= nextCleanup) {
				const cutoff = new Date(time - 30 * day).toISOString();
				deploy.run('系统', () => {
					db.prepare('DELETE FROM submission_receipts WHERE received_at<=?').run(time - day);
					for (const { id } of db.prepare('SELECT id FROM posts WHERE deleted_at<=?').all(cutoff))
						cms.purge(String(id), '系统');
				});
				nextCleanup = time + day;
			}
			const due = "deleted_at IS NULL AND status='scheduled' AND scheduled_at<=?";
			const at = new Date(time).toISOString();
			const actors = db
				.prepare(`SELECT DISTINCT data->>'scheduledBy' AS actor FROM posts WHERE ${due}`)
				.all(at);
			for (const row of actors) {
				const actor = String(row.actor);
				deploy.run(
					actor,
					() => {
						const rows = db
							.prepare(
								`SELECT id,data->>'version' AS version FROM posts WHERE ${due} AND data->>'scheduledBy'=? ORDER BY scheduled_at,rowid`,
							)
							.all(at, actor);
						for (const { id, version } of rows) cms.publishPost(String(id), Number(version), actor);
					},
					true,
					'schedule',
				);
			}
			const earliest = db
				.prepare(
					'SELECT min(scheduled_at) AS at FROM posts WHERE scheduled_at IS NOT NULL AND deleted_at IS NULL',
				)
				.get()?.at;
			wake(Math.min(nextCleanup, earliest ? Date.parse(String(earliest)) : Infinity));
		} catch (error) {
			report(deps, error, '定时任务', '文章维护');
			wake(time + 60_000);
		}
	}
	return { wake, run, close: () => cancel?.() };
}
