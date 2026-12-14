import { controller } from '../src/dom/controller.ts';
import { browserLayout, lineRights } from '../src/dom/layout.ts';
import { probe } from '../src/dom/probe.ts';
import type { Fonts } from '../src/dom/read.ts';

declare const sampleFonts: Fonts;

interface Result {
	id: string;
	planned: number;
	atomWidths: number[];
	actual: number;
	rightDelta: number[];
	justify: boolean[];
	overflow: number;
	fallback: boolean;
	unchanged: boolean;
	aligned: boolean;
}

const layout = browserLayout();
const capabilities = await probe(sampleFonts, layout);
const { failures, full, softBreak, forcedBreak, justify, manual, spaceCut } = capabilities;
const elements = [...document.querySelectorAll<HTMLElement>('.engine')];
const originals = new Map(elements.map((element) => [element, element.textContent]));
const results = new Map<HTMLElement, Result>();

// 多出的断点可能只把数字移到上一行，总行数不变。校样时逐个核对软断点两侧的文字。
function cutsAligned(element: HTMLElement, float?: Element) {
	const before = document.createRange();
	before.selectNodeContents(element);
	if (float) before.setStartAfter(float);
	const after = before.cloneRange();
	for (const cut of element.querySelectorAll('.bt-cut')) {
		before.setEndBefore(cut);
		after.setStartAfter(cut);
		if (before.getBoundingClientRect().bottom > after.getBoundingClientRect().top) return false;
	}
	return true;
}

function measure(
	element: HTMLElement,
	leading: number,
	float?: Element,
	atoms?: readonly Element[],
) {
	const rights = lineRights(element, leading, float, atoms);
	const box = element.getBoundingClientRect();
	return {
		id: element.closest('section')?.id ?? '',
		actual: rights.length,
		rightDelta: rights.map((right) => Number((right - box.right).toFixed(3))),
		overflow: element.scrollWidth - element.clientWidth,
		unchanged: element.textContent === originals.get(element),
		aligned: cutsAligned(element, float),
	};
}

const engine = controller(
	{ fonts: sampleFonts },
	{
		...layout,
		check(element, plan, leading, float, atoms) {
			const ok = layout.check(element, plan, leading, float, atoms);
			results.set(element, {
				...measure(element, leading, float, atoms),
				planned: plan.lines.length,
				atomWidths: plan.fragments.flatMap((part) => (part.kind === 'atom' ? [part.width] : [])),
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
			atomWidths: [],
			justify: [],
			fallback: true,
		};
		const output = element.closest('section')?.querySelector('output');
		if (output) {
			output.toggleAttribute('data-fail', row.fallback || !row.aligned);
			const note = row.fallback ? ' · 已退回' : row.aligned ? '' : ' · 断点偏移';
			output.textContent = row.planned
				? `计划 ${row.planned} 行 · 实排 ${row.actual} 行${note}`
				: '未接管';
			output.title = `逐行右缘偏差（px）：${row.rightDelta.join('、')}`;
		}
		return row;
	});
	const count = rows.filter((row) => !row.fallback).length;
	const status = document.getElementById('status');
	if (status) {
		status.textContent = engine.supported
			? `接管 ${count} / ${rows.length} 段 · ${justify ? '两端对齐' : manual ? '补均排' : '无伸展'}`
			: '启动自检未通过，保留原生排版';
		status.toggleAttribute('data-fail', count !== rows.length || rows.some((row) => !row.aligned));
		status.title = [
			`软断 ${softBreak}，强断 ${forcedBreak}，汉字两端对齐 ${justify}，软断点加词距 ${spaceCut}`,
			...failures,
		].join('；');
	}
	Object.assign(window, {
		typesetReport: {
			viewport: window.innerWidth,
			supported: engine.supported,
			softBreak,
			forcedBreak,
			justify,
			manual,
			spaceCut,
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
