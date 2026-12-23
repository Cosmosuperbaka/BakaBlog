import type { Activity, ActivityAction, DeployRecord } from '@bakablog/contract';
import { editPath } from '../lib/admin.svelte.ts';

export { actionLabel } from '@bakablog/contract';

/** 动作的轻重：删除与失败用朱红，发布用松绿，其余是墨色。 */
export function actionTone(action: ActivityAction): 'danger' | 'ok' | 'neutral' {
	if (/delete|purge|failed/.test(action)) return 'danger';
	if (/publish$/.test(action) && !action.endsWith('unpublish')) return 'ok';
	return 'neutral';
}

/** 对着文章做的事，给出那篇的编辑页；移进回收站和永久删除的打不开，不给。 */
export function subjectLink({ action, subjectId }: Pick<Activity, 'action' | 'subjectId'>) {
	return subjectId && /^post\.(?!trash|purge)/.test(action) ? editPath(subjectId) : null;
}

export const deployTrigger: Record<DeployRecord['trigger'], string> = {
	manual: '手动',
	publish: '内容变化',
	schedule: '定时发布',
};
