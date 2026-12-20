import { expect, it } from 'vitest';
import boldTable from '../fixtures/tables/bold.json' with { type: 'json' };
import monoTable from '../fixtures/tables/mono.json' with { type: 'json' };
import serifTable from '../fixtures/tables/serif.json' with { type: 'json' };
import {
	explain,
	type FontTable,
	type Fragment,
	planParagraph,
	prepareParagraph,
	type TextFragment,
	typeset,
} from './index.ts';

const [serif, bold, mono] = [serifTable, boldTable, monoTable] as unknown as [
	FontTable,
	FontTable,
	FontTable,
];
function text(s: string, face = 'serif'): TextFragment {
	const tables = face === 'mono' ? [mono, serif] : face === 'bold' ? [bold, serif] : [serif, bold];
	return {
		kind: 'text',
		text: s,
		size: face === 'mono' ? 15 : 18,
		code: face === 'mono',
		fullWidth: face !== 'mono',
		font: {
			id: face,
			tables,
			measure(value) {
				throw new Error(`样文有表外字：${value}`);
			},
		},
	};
}
it('三张真实字宽表：对话、书名、夹注、词组与数字单位', () => {
	const f = [
		text(
			'她合上《桥上的小灯》，问：“今天还记水位吗？”我翻到记录簿（封皮上写着 River Notes），添上 23℃ 和 68%，又给桥栏的刻线描了一笔。',
		),
	];
	expect(explain(typeset(f, { widths: [216, 252] }))).toMatchSnapshot();
	expect(
		explain(
			typeset(
				[
					text(
						'“雨停了。”阿禾·林把纸船放回积水。她在船尾写下 Lake Map，又在旁边画了三座小桥……桥下各留一扇窗。',
						'bold',
					),
				],
				{ widths: 222 },
			),
		),
	).toMatchSnapshot();
});
it('跨节点代码、内边距、长网址、强制换行与脚注', () => {
	const f: Fragment[] = [
		text('把观测稿放进'),
		{ kind: 'edge', side: 'start', width: 3, barrier: true },
		text('notes/river_bank.v2-初稿', 'mono'),
		{ kind: 'edge', side: 'end', width: 3, barrier: true },
		text('，再抄下这一站的地址：'),
		text('https://example.com/observatory/riverbank/winter-notebook'),
		{ kind: 'break' },
		text('桥脚的白线'),
		{ kind: 'atom', width: 8, attachPrevious: true },
		text('要等到退潮再量。'),
	];
	expect(explain(typeset(f, { widths: 189 }))).toMatchSnapshot();
});
it('长段和整篇分段文章的热规划有宽松回归上限', () => {
	const s = '风从桥底转了一个弯，《北岸手记》又添了 3 页。';
	const p = prepareParagraph([text(s.repeat(250).slice(0, 5000))]),
		short = prepareParagraph([text(s.repeat(8).slice(0, 150))]);
	for (let i = 0; i < 3; i++) planParagraph(p, { widths: 576 });
	const start = performance.now();
	expect(planParagraph(p, { widths: 576 }).lines.length).toBeGreaterThan(100);
	for (let i = 0; i < 200; i++) planParagraph(short, { widths: 576 });
	expect(performance.now() - start).toBeLessThan(1500);
});
