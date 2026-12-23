import type { LintIssue } from './types.ts';

/** 发布前检查结果的叫法与先后，两种编辑面共用。 */
export type IssueLevel = LintIssue['level'];

const rank: Record<IssueLevel, number> = { error: 0, warning: 1, hint: 2 };
export const levelName: Record<IssueLevel, string> = {
	error: '错误',
	warning: '建议修改',
	hint: '提示',
};

/** 按严重程度、再按行号排好；与具体行无关的排在同一级的最前面。 */
export function sortIssues(issues: readonly LintIssue[]): LintIssue[] {
	return [...issues].sort((a, b) => rank[a.level] - rank[b.level] || (a.line ?? 0) - (b.line ?? 0));
}
