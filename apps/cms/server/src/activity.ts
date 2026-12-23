import { type ActivityAction, activitySchema } from '@bakablog/contract';
import type { Dependencies } from './deps.ts';

const mergeWindow = 600_000;

// 调用方在业务事务内传入可公开的对象名称，正文和请求载荷不进入记录。
export function activity(
	deps: Dependencies,
	action: ActivityAction,
	actor: string,
	subject = '',
	subjectId: string | null = null,
) {
	const time = deps.now();
	// 编辑器停笔就保存一次。同一个人接着改同一篇，只更新刚才那条，别的记录才不会被挤掉。
	const last =
		action === 'post.update'
			? deps.db
					.prepare(`SELECT id,data->>'action' AS action,data->>'actor' AS actor,
					data->>'subjectId' AS subjectId,data->>'createdAt' AS createdAt
					FROM activity WHERE login_failure=0 ORDER BY rowid DESC LIMIT 1`)
					.get()
			: undefined;
	const again =
		last?.action === action &&
		last.actor === actor &&
		last.subjectId === subjectId &&
		time.getTime() - Date.parse(String(last.createdAt)) <= mergeWindow;
	const id = again ? String(last.id) : deps.newId();
	const item = activitySchema.parse({
		id,
		action,
		actor,
		subject: subject.slice(0, activitySchema.shape.subject.maxLength ?? undefined).toWellFormed(),
		subjectId,
		createdAt: time.toISOString(),
	});
	if (again) {
		deps.db.prepare('UPDATE activity SET data=? WHERE id=?').run(JSON.stringify(item), id);
		return;
	}
	deps.db.prepare('INSERT INTO activity(id,data) VALUES(?,?)').run(id, JSON.stringify(item));
	const failure = Number(action === 'auth.login_failed');
	deps.db
		.prepare(
			`DELETE FROM activity WHERE login_failure=? AND rowid <=
		 (SELECT rowid FROM activity WHERE login_failure=? ORDER BY rowid DESC LIMIT 1 OFFSET ?)`,
		)
		.run(failure, failure, failure ? 200 : 2000);
}
