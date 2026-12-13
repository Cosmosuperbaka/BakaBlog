import { controller } from '../src/dom/controller.ts';
import { browserLayout, lineRights } from '../src/dom/layout.ts';
import { probe } from '../src/dom/probe.ts';
import type { Fonts } from '../src/dom/read.ts';

declare const sampleFonts: Fonts;

interface Result {
	id: string;
	planned: number;
	actual: number;
	rightDelta: number[];
	justify: boolean[];
	overflow: number;
	fallback: boolean;
	unchanged: boolean;
}

const layout = browserLayout();
const capabilities = await probe(sampleFonts, layout);
const { failures, full, softBreak, forcedBreak, justify } = capabilities;
const elements = [...document.querySelectorAll<HTMLElement>('.engine')];
const originals = new Map(elements.map((element) => [element, element.textContent]));
const results = new Map<HTMLElement, Result>();

function measure(element: HTMLElement, leading: number, float?: Element) {
	const rights = lineRights(element, leading, float);
	const box = element.getBoundingClientRect();
	return {
		id: element.closest('section')?.id ?? '',
		actual: rights.length,
		rightDelta: rights.map((right) => Number((right - box.right).toFixed(3))),
		overflow: element.scrollWidth - element.clientWidth,
		unchanged: element.textContent === originals.get(element),
	};
}

const engine = controller(
	{ fonts: sampleFonts },
	{
		...layout,
		check(element, plan, leading, float) {
			const ok = layout.check(element, plan, leading, float);
			results.set(element, {
				...measure(element, leading, float),
				planned: plan.lines.length,
				justify: plan.lines.map((line) => line.break === 'soft' && line.slots > 0),
				fallback: !ok,
			});
			return ok;
		},
	},
	capabilities,
);

function verify() {
	engine.reset(elements);
	results.clear();
	engine.typeset(elements);
	const rows = elements.map((element) => {
		const row = results.get(element) ?? {
			...measure(
				element,
				Number.parseFloat(layout.style(element).lineHeight),
				element.querySelector('.md-dropcap') ?? undefined,
			),
			planned: 0,
			justify: [],
			fallback: true,
		};
		const output = element.closest('section')?.querySelector('output');
		if (output) {
			output.toggleAttribute('data-fail', row.fallback);
			output.textContent = row.planned
				? `计划 ${row.planned} 行 · 实排 ${row.actual} 行${row.fallback ? ' · 已退回' : ''}`
				: '未接管';
			output.title = `逐行右缘偏差（px）：${row.rightDelta.join('、')}`;
		}
		return row;
	});
	const count = rows.filter((row) => !row.fallback).length;
	const status = document.getElementById('status');
	if (status) {
		status.textContent = engine.supported
			? `接管 ${count} / ${rows.length} 段 · ${justify ? '两端对齐' : '无伸展'}`
			: '启动自检未通过，保留原生排版';
		status.toggleAttribute('data-fail', count !== rows.length);
		status.title = [
			`软断 ${softBreak}，强断 ${forcedBreak}，汉字两端对齐 ${justify}`,
			...failures,
		].join('；');
	}
	Object.assign(window, {
		typesetReport: {
			supported: engine.supported,
			softBreak,
			forcedBreak,
			justify,
			failures,
			fullWidth: [...full],
			rows,
		},
	});
}

let frame = 0;
window.addEventListener('resize', () => {
	cancelAnimationFrame(frame);
	frame = requestAnimationFrame(verify);
});
verify();
