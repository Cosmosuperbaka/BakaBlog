import { ensureSyntaxTree } from '@codemirror/language';
import { EditorSelection, EditorState, type StateCommand } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import {
	insertFootnote,
	insertLink,
	insertTable,
	insertTemplate,
	linkForPaste,
	moveCell,
	setHeading,
	toggleInline,
	toggleLines,
	wrapSelectionFilter,
} from './commands.ts';
import { paperMarkdown } from './language.ts';
import { enterMarkup, indentListItem, outdentListItem, renumberFilter } from './lists.ts';

/** 用 `‸` 标光标、`«` `»` 标选区，避开 Markdown 自己会用到的符号。 */
function make(source: string) {
	const anchor = source.indexOf('«');
	const head = source.indexOf('»');
	let doc = source;
	let selection: EditorSelection;
	if (anchor >= 0 && head > anchor) {
		doc = source.slice(0, anchor) + source.slice(anchor + 1, head) + source.slice(head + 1);
		selection = EditorSelection.single(anchor, head - 1);
	} else {
		const at = source.indexOf('‸');
		doc = source.replace('‸', '');
		selection = EditorSelection.single(at < 0 ? doc.length : at);
	}
	const state = EditorState.create({
		doc,
		selection,
		extensions: [
			paperMarkdown(),
			EditorState.transactionFilter.of(renumberFilter),
			EditorState.transactionFilter.of(wrapSelectionFilter),
		],
	});
	ensureSyntaxTree(state, state.doc.length, 5000);
	return state;
}

function run(state: EditorState, command: StateCommand) {
	let next = state;
	const handled = command({
		state,
		dispatch: (tr) => {
			next = tr.state;
		},
	});
	return { handled, state: next };
}

const show = (state: EditorState) => {
	const { from, to } = state.selection.main;
	const doc = state.doc.toString();
	return from === to
		? `${doc.slice(0, from)}‸${doc.slice(from)}`
		: `${doc.slice(0, from)}«${doc.slice(from, to)}»${doc.slice(to)}`;
};

describe('行内标记', () => {
	it('给选区加着重，再按一次去掉', () => {
		const once = run(make('今天«很好»。'), toggleInline('**')).state;
		expect(show(once)).toBe('今天**«很好»**。');
		expect(show(run(once, toggleInline('**')).state)).toBe('今天«很好»。');
	});
	it('选区本身带着标记时也能去掉', () => {
		expect(show(run(make('«**很好**»'), toggleInline('**')).state)).toBe('«很好»');
	});
	it('强调不会把着重拆掉一半', () => {
		expect(show(run(make('**«很好»**'), toggleInline('*')).state)).toBe('***«很好»***');
	});
	it('没有选区时插入一对标记，光标在中间', () => {
		expect(show(run(make('甲‸乙'), toggleInline('`')).state)).toBe('甲`‸`乙');
	});
});

describe('标题与列表', () => {
	it('设成二级标题，再设一次还原', () => {
		const once = run(make('章节‸'), setHeading(2)).state;
		expect(once.doc.toString()).toBe('## 章节');
		expect(run(once, setHeading(2)).state.doc.toString()).toBe('章节');
		expect(run(make('### 章节‸'), setHeading(2)).state.doc.toString()).toBe('## 章节');
	});
	it('多行变成有序列表并依次编号', () => {
		const state = run(make('«甲\n乙\n丙»'), toggleLines('ol')).state;
		expect(state.doc.toString()).toBe('1. 甲\n2. 乙\n3. 丙');
	});
	it('无序列表换成任务列表', () => {
		expect(run(make('- 甲‸'), toggleLines('task')).state.doc.toString()).toBe('- [ ] 甲');
	});
	it('引用再按一次取消', () => {
		expect(run(make('> 甲‸'), toggleLines('quote')).state.doc.toString()).toBe('甲');
	});
});

describe('回车延续列表', () => {
	const enter = (source: string) => show(run(make(source), enterMarkup).state);
	it('延续无序列表、任务列表与引用', () => {
		expect(enter('- 甲‸')).toBe('- 甲\n- ‸');
		expect(enter('- [x] 甲‸')).toBe('- [x] 甲\n- [ ] ‸');
		expect(enter('> 甲‸')).toBe('> 甲\n> ‸');
	});
	it('有序列表的下一项编号加一，后面的项跟着顺延', () => {
		expect(enter('1. 甲‸\n2. 乙')).toBe('1. 甲\n2. ‸\n3. 乙');
	});
	it('空项上回车退出列表', () => {
		expect(enter('- 甲\n- ‸')).toBe('- 甲\n\n‸');
		expect(enter('> 甲\n> ‸')).toBe('> 甲\n\n‸');
		expect(enter('- 甲\n  - ‸')).toBe('- 甲\n- ‸');
	});
});

describe('有序列表重编号', () => {
	it('删掉中间一项后，后面的编号补上', () => {
		const state = make('1. 甲\n2. 乙\n3. 丙');
		const line = state.doc.line(2);
		const next = state.update({
			changes: { from: line.from - 1, to: line.to },
			userEvent: 'delete',
		}).state;
		expect(next.doc.toString()).toBe('1. 甲\n2. 丙');
	});
	it('只改一项的编号数字时不会被改回去', () => {
		const state = make('1. 甲\n2. 乙');
		const next = state.update({
			changes: { from: 0, to: 1, insert: '5' },
			userEvent: 'input.type',
		}).state;
		expect(next.doc.toString()).toBe('5. 甲\n2. 乙');
	});
	it('缩进成子项后从 1 起，原来的列表重排', () => {
		const state = run(make('1. 甲\n2. 乙‸\n3. 丙'), indentListItem).state;
		expect(state.doc.toString()).toBe('1. 甲\n   1. 乙\n2. 丙');
		const back = run(state, outdentListItem).state;
		expect(back.doc.toString()).toBe('1. 甲\n2. 乙\n3. 丙');
	});
	it('无序列表缩进两格，连带子项一起', () => {
		const state = run(make('- 甲\n- 乙‸\n  - 子\n- 丙'), indentListItem).state;
		expect(state.doc.toString()).toBe('- 甲\n  - 乙\n    - 子\n- 丙');
	});
	it('第一项不能再缩进', () => {
		const { state } = run(make('- 甲‸\n- 乙'), indentListItem);
		expect(state.doc.toString()).toBe('- 甲\n- 乙');
	});
});

describe('放进一张表格', () => {
	const table = '| 甲 | 乙 |\n| --- | --- |';
	const insert = (source: string) => {
		const state = make(source);
		const spec = insertTable(state, table);
		return spec && show(state.update(spec).state);
	};

	it('自成一段：在一行中间时放到这一行后面，选中的字换掉', () => {
		expect(insert('一句‸话\n\n下一段')).toBe(`一句话\n\n${table}‸\n\n下一段`);
		expect(insert('‸')).toBe(`${table}‸`);
		expect(insert('甲\n\n«旧的»\n')).toBe(`甲\n\n${table}‸\n`);
	});

	it('光标在另一张表格里时放到它后面，不把它拆开', () => {
		const old = '| 旧 | 表 |\n| --- | --- |\n| 一 | 二 |';
		expect(insert(old.replace('旧', '旧‸'))).toBe(`${old}\n\n${table}‸`);
	});

	it('代码块里不放', () => {
		expect(insert('```\n甲‸\n```')).toBeNull();
	});
});

describe('表格跳格', () => {
	const table = '| 甲 | 乙 |\n| --- | --- |\n| 1 | 2 |';
	it('Tab 去下一格并选中内容，跨过分隔行', () => {
		const start = make(table.replace('甲', '甲‸'));
		const a = run(start, moveCell(1)).state;
		expect(a.sliceDoc(a.selection.main.from, a.selection.main.to)).toBe('乙');
		const b = run(a, moveCell(1)).state;
		expect(b.sliceDoc(b.selection.main.from, b.selection.main.to)).toBe('1');
		const c = run(b, moveCell(-1)).state;
		expect(c.sliceDoc(c.selection.main.from, c.selection.main.to)).toBe('乙');
	});
	it('最后一格再按 Tab 补一行', () => {
		const end = make(table.replace('2 |', '2‸ |'));
		const next = run(end, moveCell(1)).state;
		expect(show(next)).toBe(`${table}\n| ‸ |  |`);
	});
	it('不在表格里时不处理', () => {
		expect(run(make('甲‸'), moveCell(1)).handled).toBe(false);
	});
});

describe('插入', () => {
	it('链接：选中的文字变成链接文字，地址被选中', () => {
		expect(show(run(make('看«这里»'), insertLink).state)).toBe('看[这里](«https://»)');
	});
	it('块级模板与上下文之间补空行', () => {
		const state = make('上文\n‸\n下文');
		const next = state.update(insertTemplate(state, '```⟨ts⟩\n\n```', { block: true })).state;
		expect(show(next)).toBe('上文\n\n```«ts»\n\n```\n\n下文');
	});
	it('脚注：引用写在光标处，定义补在文末', () => {
		const next = run(make('正文‸。'), insertFootnote).state;
		expect(show(next)).toBe('正文[^1]。\n\n[^1]: «注释内容»');
	});
});

describe('成对符号与粘贴链接', () => {
	it('有选区时输入开括号会包住选区，全角也一样', () => {
		const state = make('他说«你好»');
		for (const [open, close] of [
			['「', '」'],
			['(', ')'],
			['“', '”'],
		] as const) {
			const sel = state.selection.main;
			const next = state.update({
				changes: { from: sel.from, to: sel.to, insert: open },
				userEvent: 'input.type',
			}).state;
			expect(show(next)).toBe(`他说${open}«你好»${close}`);
		}
	});
	it('没有选区时照常输入', () => {
		const state = make('甲‸');
		const next = state.update({
			changes: { from: 1, insert: '「' },
			userEvent: 'input.type',
		}).state;
		expect(next.doc.toString()).toBe('甲「');
	});
	it('选中文字后粘贴网址变成链接', () => {
		expect(linkForPaste('这篇文章', 'https://example.com/a')).toBe(
			'[这篇文章](https://example.com/a)',
		);
		expect(linkForPaste('', 'https://example.com')).toBeNull();
		expect(linkForPaste('文字', '不是网址')).toBeNull();
		expect(linkForPaste('https://a.example', 'https://example.com')).toBeNull();
		expect(linkForPaste('[1]', 'https://example.com/(x)')).toBe(
			'[\\[1\\]](<https://example.com/(x)>)',
		);
	});
});
