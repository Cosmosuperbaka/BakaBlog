/** biome-ignore-all lint/style/noNonNullAssertion: 列下标由同一次切分或已检查的区间给出。 */
import type { Plan, Position } from './model.ts';

const number = (n: number) => Number(n.toFixed(2));
const endMarks = { soft: '↝', forced: '↵', source: '⏎', end: '¶' };
/** 每条物理行只输出一行；原文的空白和控制符用可见记号表示。 */
export function explain(plan: Plan): string {
	const offsets = [0];
	const source = plan.fragments
		.map((f) => {
			const value =
				f.kind === 'text'
					? f.text
					: f.kind === 'atom'
						? '▣'
						: f.kind === 'break'
							? '↲'
							: f.side === 'start'
								? '‹'
								: '›';
			offsets.push(offsets.at(-1)! + value.length);
			return value;
		})
		.join('');
	const at = (p: Position) => offsets[p.fragment]! + p.offset;
	return plan.lines
		.map((l) => {
			const notes = new Map<number, string[]>();
			for (const a of l.adjustments) {
				const before = a.side === 'left' || a.kind === 'full-width',
					index = at(before ? a.start : a.end);
				const tag =
					a.kind === 'full-width'
						? '全'
						: a.kind === 'insert'
							? '距'
							: a.kind === 'space'
								? '空'
								: before
									? '左'
									: '右';
				const marks = notes.get(index) ?? [];
				marks.push(
					'〔' +
						tag +
						(a.kind === 'full-width' ? '' : (a.delta > 0 ? '+' : '') + number(a.delta)) +
						'〕',
				);
				notes.set(index, marks);
			}
			let body = '';
			const end = at(l.end);
			for (let i = at(l.start); i <= end; i++) {
				body += (notes.get(i) ?? []).join('');
				if (i < end)
					body += source
						.charAt(i)
						.replace(/[\t\r\n\f]/gu, '␣')
						.replaceAll(' ', '␠')
						.replace(/[\u200b\u2060\ufeff\u00ad]/gu, '¦');
			}
			return (
				body +
				endMarks[l.break] +
				'  自然/版心 ' +
				number(l.natural) +
				'/' +
				number(l.available) +
				'  挤 ' +
				l.compression.map(number).join('/') +
				'  余 ' +
				number(l.slack) +
				'/' +
				l.slots +
				'  价 ' +
				number(Object.values(l.costs).reduce((a, b) => a + b, 0)) +
				(l.overflow ? `  溢 ${number(l.overflow)}` : '') +
				(l.orphan ? '  孤字' : '') +
				(l.rules.length ? `  ${l.rules.join('、')}` : '')
			);
		})
		.join('\n');
}
