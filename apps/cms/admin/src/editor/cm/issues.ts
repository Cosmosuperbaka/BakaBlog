/**
 * 发布前检查的结果：行号旁的标记与整行的淡底色。
 * 结果是页面按某一版正文算的，之后继续编辑时标记跟着文字移动，直到页面送来新的结果。
 */
import type { LintIssue } from '@bakablog/contract';
import { RangeSet, StateEffect, StateField, type Text } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, GutterMarker, gutter } from '@codemirror/view';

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

class IssueMarker extends GutterMarker {
	readonly level: IssueLevel;
	readonly messages: readonly string[];
	constructor(level: IssueLevel, messages: readonly string[]) {
		super();
		this.level = level;
		this.messages = messages;
	}
	override eq(other: IssueMarker) {
		return other.level === this.level && other.messages.join('\n') === this.messages.join('\n');
	}
	override toDOM() {
		const dot = document.createElement('span');
		dot.className = 'cm-issue-mark';
		dot.dataset.level = this.level;
		dot.title = this.messages.join('\n');
		return dot;
	}
}

export const setIssues = StateEffect.define<readonly LintIssue[]>();

interface IssueState {
	markers: RangeSet<IssueMarker>;
	lines: DecorationSet;
}

function fromIssues(doc: Text, issues: readonly LintIssue[]): IssueState {
	const byLine = new Map<number, LintIssue[]>();
	for (const issue of issues) {
		if (issue.line === null || issue.line > doc.lines) continue;
		const list = byLine.get(issue.line) ?? [];
		list.push(issue);
		byLine.set(issue.line, list);
	}
	const markers = [];
	const lines = [];
	for (const [n, list] of [...byLine].sort((a, b) => a[0] - b[0])) {
		const top = sortIssues(list)[0] as LintIssue;
		const at = doc.line(n).from;
		markers.push(
			new IssueMarker(
				top.level,
				list.map((i) => i.message),
			).range(at),
		);
		lines.push(
			Decoration.line({ class: 'cm-issue-line', attributes: { 'data-level': top.level } }).range(
				at,
			),
		);
	}
	return { markers: RangeSet.of(markers), lines: Decoration.set(lines) };
}

export const issueField = StateField.define<IssueState>({
	create: () => ({ markers: RangeSet.empty, lines: Decoration.none }),
	update(value, tr) {
		for (const effect of tr.effects)
			if (effect.is(setIssues)) return fromIssues(tr.state.doc, effect.value);
		if (!tr.docChanged) return value;
		return {
			markers: value.markers.map(tr.changes),
			lines: value.lines.map(tr.changes),
		};
	},
	provide: (field) => EditorView.decorations.from(field, (v) => v.lines),
});

export const issueGutter = [
	issueField,
	gutter({
		class: 'cm-issue-gutter',
		markers: (view) => view.state.field(issueField).markers,
	}),
];
