import type { ActivityAction, DeployRecord } from '@bakablog/contract';

export { actionLabel } from '@bakablog/contract';

/** 动作的轻重：删除、失败用朱砂，发布用石绿，其余淡墨。 */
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
