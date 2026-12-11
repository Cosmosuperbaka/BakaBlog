import type { StatsResponse } from '@bakablog/contract';
import type { Documents } from './db.ts';
import type { Dependencies } from './deps.ts';

export function statistics({ db, now }: Dependencies, store: Documents): StatsResponse {
	const timeZone = store.settings.get('site').timezone;
	const format = new Intl.DateTimeFormat('sv-SE', {
		timeZone,
		year: 'numeric',
		month: '2-digit',
		day: '2-digit',
	});
	const today = format.format(now());
	const first = new Date(Date.parse(today) - 370 * 86400000).toISOString().slice(0, 10);
	const days = new Map<string, StatsResponse['days'][number]>();
	for (const key of ['posts', 'notes'] as const) {
		const visible = key === 'posts' ? 'AND deleted_at IS NULL' : '';
		const rows = db
			.prepare(
				`SELECT data->>'publishedAt' AS time FROM ${key} WHERE status='published' ${visible} AND time>=?`,
			)
			.iterate(new Date(Date.parse(first) - 86400000).toISOString());
		for (const row of rows) {
			const date = format.format(new Date(String(row.time)));
			if (date < first || date > today) continue;
			const day = days.get(date) ?? { date, posts: 0, notes: 0 };
			day[key]++;
			days.set(date, day);
		}
	}
	const counts = (table: Documents['notes'] | Documents['albums']) => ({
		draft: table.count("WHERE status='draft'"),
		published: table.count("WHERE status='published'"),
	});
	const countPosts = (status: string) =>
		store.posts.count('WHERE deleted_at IS NULL AND status=?', status);
	return {
		posts: {
			draft: countPosts('draft'),
			published: countPosts('published'),
			scheduled: countPosts('scheduled'),
			trashed: store.posts.count('WHERE deleted_at IS NOT NULL'),
		},
		notes: counts(store.notes),
		albums: counts(store.albums),
		projects: store.projects.count(),
		pages: store.pages.count(),
		media: store.media.count(),
		mediaBytes: Number(db.prepare("SELECT sum(data->>'size') AS n FROM media").get()?.n ?? 0),
		words: Number(
			db
				.prepare(
					"SELECT sum(words) AS n FROM posts WHERE deleted_at IS NULL AND status='published'",
				)
				.get()?.n ?? 0,
		),
		days: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)),
		pendingDeploy: Boolean(
			db.prepare('SELECT 1 FROM deploy_progress WHERE generation>deployed').get(),
		),
		lastDeploy: store.deployRecords.list('ORDER BY rowid DESC LIMIT 1')[0] ?? null,
	};
}
