import { type ActivityAction, activitySchema } from '@bakablog/contract';
import type { Dependencies } from './deps.ts';

// 调用方在业务事务内传入可公开的对象名称，正文和请求载荷不进入记录。
export function activity(
	deps: Dependencies,
	action: ActivityAction,
	actor: string,
	subject = '',
	subjectId: string | null = null,
) {
	const id = deps.newId();
	const item = activitySchema.parse({
		id,
		action,
		actor,
		subject: subject.slice(0, activitySchema.shape.subject.maxLength ?? undefined).toWellFormed(),
		subjectId,
		createdAt: deps.now().toISOString(),
	});
	deps.db.prepare('INSERT INTO activity(id,data) VALUES(?,?)').run(id, JSON.stringify(item));
	const failure = Number(action === 'auth.login_failed');
	deps.db
		.prepare(
			`DELETE FROM activity WHERE login_failure=? AND rowid <=
		 (SELECT rowid FROM activity WHERE login_failure=? ORDER BY rowid DESC LIMIT 1 OFFSET ?)`,
		)
		.run(failure, failure, failure ? 200 : 2000);
}
