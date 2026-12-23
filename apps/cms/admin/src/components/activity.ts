import type { ActivityAction, DeployRecord } from '@bakablog/contract';

export { actionLabel } from '@bakablog/contract';

/** 动作的轻重：删除与失败用朱红，发布用松绿，其余是墨色。 */
export function actionTone(action: ActivityAction): 'danger' | 'ok' | 'neutral' {
	if (/delete|purge|failed/.test(action)) return 'danger';
	if (/publish$/.test(action) && !action.endsWith('unpublish')) return 'ok';
	return 'neutral';
}

export const deployTrigger: Record<DeployRecord['trigger'], string> = {
	manual: '手动',
	publish: '内容变化',
	schedule: '定时发布',
};
