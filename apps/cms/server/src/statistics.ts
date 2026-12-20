import type { StatsResponse } from '@bakablog/contract';
import type { Documents } from './db.ts';
import type { Dependencies } from './deps.ts';

export function statistics({ db }: Dependencies, store: Documents): StatsResponse {
	const countPosts = (status: string) =>
		store.posts.count('WHERE deleted_at IS NULL AND status=?', status);
	return {
		posts: {
			draft: countPosts('draft'),
			published: countPosts('published'),
			scheduled: countPosts('scheduled'),
			trashed: store.posts.count('WHERE deleted_at IS NOT NULL'),
		},
		pendingComments: store.comments.count("WHERE status='pending'"),
		pendingFriendApplications: store.applications.count(),
		media: store.media.count(),
		mediaBytes: Number(db.prepare("SELECT sum(data->>'size') AS n FROM media").get()?.n ?? 0),
		words: Number(
			db
				.prepare(
					"SELECT sum(words) AS n FROM posts WHERE deleted_at IS NULL AND status='published'",
				)
				.get()?.n ?? 0,
		),
		pendingChanges: Number(db.prepare('SELECT count(*) AS n FROM pending_changes').get()?.n),
		lastDeploy: store.deployRecords.list('ORDER BY rowid DESC LIMIT 1')[0] ?? null,
	};
}
