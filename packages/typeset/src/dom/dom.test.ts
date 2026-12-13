// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FontTable } from '../font.ts';
import type { Adjustment } from '../model.ts';
import { planParagraph, prepareParagraph } from '../planner.ts';
import { controller } from './controller.ts';
import { browserLayout, type Layout, lineRights } from './layout.ts';
import { probe } from './probe.ts';
import { contentWidth, geometry, readSource } from './read.ts';
import { edits, write } from './write.ts';

const table: FontTable = { unitsPerEm: 1000, advances: [[0x4e00, 0x5200, 1000]] };
const fonts = { 'Baka Serif': table, Kai: { unitsPerEm: 1000, advances: [] } };
const full = new Set(['Baka Serif']);

function paragraph(html = '甲乙丙丁戊己庚辛壬癸') {
	const element = document.createElement('p');
	element.innerHTML = html;
	document.body.append(element);
	return element;
}

function fixture() {
	const styles = new Map<Element, Partial<CSSStyleDeclaration>>();
	const measure = vi.fn((_font: string, text: string) => [...text].length * 8);
	const check = vi.fn<Layout['check']>(() => true);
	const layout: Layout = {
		style: (element) =>
			({
				display: element.matches('p,div') ? 'block' : 'inline',
				cssFloat: 'none',
				fontSize: '16px',
				lineHeight: '24px',
				fontFamily: '"Baka Serif", missing, Kai, serif',
				fontStyle: 'normal',
				fontWeight: '400',
				textTransform: 'none',
				whiteSpace: 'normal',
				direction: 'ltr',
				writingMode: 'horizontal-tb',
				textIndent: '0px',
				wordSpacing: 'normal',
				letterSpacing: '0px',
				...styles.get(element),
			}) as CSSStyleDeclaration,
		box: (element) => ({
			width: Number(element.getAttribute('data-width') ?? (element.matches('p') ? 64 : 20)),
			height: 46,
		}),
		measure,
		check,
	};
	const read = (element: HTMLElement) =>
		readSource(element, layout.style(element), layout, fonts, full);
	return {
		layout,
		styles,
		measure,
		check,
		read,
		engine: controller({ fonts }, layout, {
			full,
			supported: true,
			justify: true,
			wrapAdjust: false,
		}),
	};
}

afterEach(() => {
	document.getSelection()?.removeAllRanges();
	document.body.replaceChildren();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

it('链接跨行时按行归并父子矩形，不把前行右缘算到末行；溢出或多行均退回', () => {
	const element = paragraph('中国人民');
	const rects = [
		[0, 80],
		[24, 48],
		[0, 80],
		[24, 40],
	].map(([top, right]) => ({ top, right, height: 16 }));
	vi.spyOn(document, 'createRange').mockReturnValue({
		selectNodeContents: vi.fn(),
		getClientRects: () => rects,
	} as unknown as Range);
	expect(lineRights(element, 24)).toEqual([80, 48]);
	const { read } = fixture();
	const prepared = prepareParagraph(read(element)?.fragments ?? []);
	const { check } = browserLayout();
	const plan = planParagraph(prepared, { widths: 32 });
	expect(check(element, plan, 24)).toBe(true);
	expect(check(element, planParagraph(prepared, { widths: 64 }), 24)).toBe(false);
	Object.defineProperty(element, 'scrollWidth', { value: element.clientWidth + 1 });
	expect(check(element, plan, 24)).toBe(false);
});

describe('启动自检', () => {
	const widths: FontTable = {
		unitsPerEm: 32,
		advances: [
			[87, 1, 24],
			[0x201c, 1, 16],
			[0x5929, 1, 32],
		],
	};
	async function launch(fail = '', missed = false) {
		const { layout } = fixture();
		const load = vi.fn(async () =>
			fail === '缺字族' ? [] : [{ status: fail === '未加载' ? 'loading' : 'loaded' }],
		);
		Object.defineProperty(document, 'fonts', {
			value: { ready: Promise.resolve(), load },
			configurable: true,
		});
		const result = await probe(
			{ Serif: widths, Kai: widths },
			{
				style: (element) =>
					({ ...layout.style(element), whiteSpace: 'nowrap' }) as CSSStyleDeclaration,
				box(element) {
					const has = (name: string) => !!element.querySelector(`.bt-${name}`);
					if (element.matches('span') && element.textContent === '天天天天')
						return { width: fail === '均排' ? 128 : 144, height: 48 };
					if (element.textContent === '天') return { width: 32, height: 48 };
					if (has('cut')) expect(element.querySelector('span.bt-cut:empty')).toBeTruthy();
					const kai = element.getAttribute('style')?.includes('Kai');
					if (has('adjust') && has('cut')) {
						const cut = element.querySelector('.bt-cut');
						expect(cut?.nextSibling?.textContent).toBe('天');
						expect(cut?.nextElementSibling?.classList.contains('bt-adjust')).toBe(true);
						expect(element.getAttribute('style')).toContain('168px');
						const broken = element.matches('.bt-wrap') ? fail === '仍漏断' : missed;
						return { width: 168, height: !kai && broken ? 48 : 96 };
					}
					if (element.matches('.bt-wrap')) {
						expect(element.querySelector('.bt-adjust')?.textContent).toBe('天');
						return { width: 168, height: kai && fail === '多断' ? 96 : 48 };
					}
					if (has('full')) {
						expect(element.querySelector('span')?.textContent).toBe('“');
						return {
							width: kai ? 16 : 32.25,
							height: 48,
						};
					}
					if (has('start') || has('end')) return { width: has(fail) ? 55.74 : 56.25, height: 48 };
					if (has('cut') || has('break')) return { width: 96, height: has(fail) ? 48 : 96 };
					return { width: fail === '字宽' ? 24.26 : 24, height: 48 };
				},
			},
			{ Serif: 300, Kai: 500 },
		);
		expect(load).toHaveBeenCalledTimes(2);
		expect(load).toHaveBeenCalledWith('300 32px "Serif"', 'W天“');
		expect(load).toHaveBeenCalledWith('500 32px "Kai"', 'W天“');
		expect(document.body.childNodes).toHaveLength(0);
		return result;
	}
	it('单字 fwid 失败只禁用该字族，宽度允许恰好 0.25 px 偏差', async () => {
		expect(await launch()).toEqual({
			supported: true,
			softBreak: true,
			forcedBreak: true,
			justify: true,
			wrapAdjust: false,
			full: new Set(['Serif']),
			failures: [],
		});
	});
	it.each([
		[false, '', false],
		[false, '多断', false],
		[true, '', true],
		[true, '多断', false],
		[true, '仍漏断', false],
	] as const)('挤压单字开关：漏断 %s，试开后 %s，预期 %s', async (missed, fail, enabled) => {
		const result = await launch(fail, missed);
		expect(result).toMatchObject({ supported: true, wrapAdjust: enabled, failures: [] });
		const { layout } = fixture();
		const engine = controller({ fonts }, layout, result);
		const p = paragraph('甲<em>乙</em>丙丁戊己');
		const original = p.outerHTML;
		engine.typeset([p]);
		expect(p.classList.contains('bt-wrap')).toBe(enabled);
		engine.reset([p]);
		expect(p.outerHTML).toBe(original);
	});
	it('缺少原生字素切分器时启动退回', async () => {
		vi.stubGlobal('Intl', {});
		const { layout } = fixture();
		const result = await probe({ Serif: widths }, layout);
		expect(result.supported).toBe(false);
		expect(result.failures).toEqual(['缺少 Intl.Segmenter']);
	});
	it('只缺汉字均排时仍接管，以排满首行优先且不手动拉字距', async () => {
		const result = await launch('均排');
		expect(result).toMatchObject({
			supported: true,
			justify: false,
			softBreak: true,
			forcedBreak: true,
			failures: [],
		});
		const { layout, check, engine } = fixture();
		const p = paragraph('甲乙丙丁戊');
		engine.typeset([p]);
		expect(check.mock.calls[0]?.[1].lines[0]?.used).toBe(48);
		engine.reset([p]);
		const fallback = controller({ fonts }, layout, result);
		fallback.typeset([p]);
		expect(check.mock.calls[1]?.[1].lines[0]?.used).toBe(64);
		expect(p.querySelector('.bt-adjust')).toBeNull();
		expect(p.querySelector('span.bt-cut:empty')).toBeTruthy();
		expect(p.textContent).toBe('甲乙丙丁戊');
		p.dataset.width = '68';
		fallback.typeset([p]);
		expect(check.mock.calls[2]?.[1].lines[0]).toMatchObject({
			slots: 0,
			perSlot: 0,
			slack: 4,
			costs: { stretch: 8000 },
		});
	});
	it.each(['缺字族', '未加载', '字宽', 'start', 'end', 'cut', 'break'])(
		'硬条件不成立时关闭：%s',
		async (failure) => {
			const { supported, softBreak, forcedBreak, failures } = await launch(failure);
			expect(supported).toBe(false);
			expect(softBreak).toBe(failure !== 'cut');
			expect(forcedBreak).toBe(failure !== 'break');
			expect(failures).toHaveLength(2);
		},
	);
});

function observers() {
	let intersect: (entries: { target: Element; isIntersecting: boolean }[]) => void = () => {};
	let resize: (entries: { target: Element; contentRect: { width: number } }[]) => void = () => {};
	let frame: () => void = () => {};
	let idle: () => void = () => {};
	const observed = new Set<Element>();
	class Observer {
		observe(node: Element) {
			observed.add(node);
		}
		unobserve(node: Element) {
			observed.delete(node);
		}
		disconnect() {
			observed.clear();
		}
	}
	vi.stubGlobal(
		'IntersectionObserver',
		class extends Observer {
			constructor(callback: typeof intersect) {
				super();
				intersect = callback;
			}
		},
	);
	vi.stubGlobal(
		'ResizeObserver',
		class extends Observer {
			constructor(callback: typeof resize) {
				super();
				resize = callback;
			}
		},
	);
	vi.stubGlobal('requestAnimationFrame', (callback: () => void) => {
		frame = callback;
		return 1;
	});
	vi.stubGlobal('requestIdleCallback', (callback: () => void) => {
		idle = callback;
		return 2;
	});
	vi.stubGlobal('cancelAnimationFrame', vi.fn());
	vi.stubGlobal('cancelIdleCallback', vi.fn());
	return {
		observed,
		frame: () => frame(),
		idle: () => idle(),
		show: (target: Element, isIntersecting = true) => intersect([{ target, isIntersecting }]),
		width: (target: HTMLElement, width: number) => {
			target.dataset.width = String(width);
			resize([{ target, contentRect: { width } }]);
		},
	};
}

describe('托管', () => {
	it('等候选区时版心改变，选区离开后进入当前一代的队列', () => {
		const events = observers();
		const { engine, check } = fixture();
		const element = paragraph();
		document.getSelection()?.selectAllChildren(element);
		const stop = engine.watch(document, 'p');
		events.width(element, 64);
		events.show(element);
		events.frame();
		events.width(element, 48);
		document.getSelection()?.removeAllRanges();
		document.dispatchEvent(new Event('selectionchange'));
		expect(check).not.toHaveBeenCalled();
		events.frame();
		expect(element.dataset.bt).toMatch(/-1$/u);
		expect(check.mock.calls[0]?.[1].lines[0]?.available).toBe(48);
		stop();
	});
	it('先排近处，空闲排远处，换宽只更新一条规则，复用准备结果', () => {
		const events = observers();
		const { engine, check, layout } = fixture();
		const far = paragraph('甲乙丙丁戊己庚辛壬癸');
		const near = paragraph('甲乙丙丁戊己庚辛壬癸');
		const style = vi.spyOn(layout, 'style');
		const stop = engine.watch(document, 'p');
		events.width(far, 64);
		events.width(near, 64);
		events.show(far, false);
		events.show(near);
		events.frame();
		expect(check.mock.calls.map(([node]) => node)).toEqual([near]);
		events.idle();
		const old = far.dataset.bt;
		expect(old).toBe(near.dataset.bt);
		expect(old).toBeTruthy();
		const rule = document.head.querySelector('style');
		events.width(near, 64);
		expect(rule?.textContent).toBe('');
		events.width(near, 48);
		expect(rule?.textContent).toContain('white-space:normal');
		expect(rule?.textContent).toContain('--bt-wrap:initial');
		expect(rule?.textContent).not.toContain(`"${old}"`);
		expect(near.dataset.bt).toBe(old);
		events.frame();
		expect(near.dataset.bt).not.toBe(old);
		expect(rule?.textContent).toContain(`:not([data-bt="${near.dataset.bt}"])`);
		expect(far.dataset.bt).toBe(old);
		expect(check.mock.calls[2]?.[1].fragments).toBe(check.mock.calls[0]?.[1].fragments);
		expect(check.mock.calls[2]?.[1].lines[0]?.available).toBe(48);
		expect(style).toHaveBeenCalledTimes(3);
		events.idle();
		expect(far.dataset.bt).toBe(near.dataset.bt);
		stop();
		expect(rule?.isConnected).toBe(false);
		expect(far.outerHTML).toBe('<p data-width="64">甲乙丙丁戊己庚辛壬癸</p>');
		expect(events.observed.size).toBe(0);
	});
	it.each([true, false])('预览整块替换，清理旧节点与观察器，影子树：%s', async (shadow) => {
		const events = observers();
		const { engine } = fixture();
		const host = document.createElement('div');
		document.body.append(host);
		const root = shadow ? host.attachShadow({ mode: 'open' }) : host;
		const old = document.createElement('section');
		const first = paragraph();
		old.append(first);
		root.append(old);
		const stop = engine.watch(root, 'section p');
		expect((shadow ? root : document.head).querySelector('style')).toBeTruthy();
		events.show(first);
		events.frame();
		expect(first.hasAttribute('data-bt')).toBe(true);
		const replacement = document.createElement('section');
		const second = paragraph();
		replacement.append(second);
		root.replaceChildren(replacement);
		await vi.waitFor(() => expect(events.observed.has(second)).toBe(true));
		expect((shadow ? root : document.head).querySelector('style')).toBeTruthy();
		expect(events.observed.has(first)).toBe(false);
		expect(first.innerHTML).toBe('甲乙丙丁戊己庚辛壬癸');
		events.show(second);
		events.frame();
		expect(second.querySelector('span.bt-cut:empty')).toBeTruthy();
		stop();
		expect(second.innerHTML).toBe('甲乙丙丁戊己庚辛壬癸');
		expect(root.querySelector('style')).toBeNull();
	});
});

describe('行内结构', () => {
	it('按节点读实体、代理对、字号、字族顺序、边与代码屏障', () => {
		const { read, styles } = fixture();
		const element = paragraph(
			'甲&amp;𠀀<a>乙<em>丙</em></a><code><b>cd</b></code><kbd>键</kbd><samp>丁</samp>',
		);
		const [link, emphasis] = element.querySelectorAll('a,em');
		if (!link || !emphasis) throw new Error();
		styles.set(link, { marginLeft: '3px', marginRight: '4px' });
		styles.set(emphasis, {
			fontFamily: "'Kai', Baka Serif",
			fontSize: '20px',
			borderLeftWidth: '2px',
			paddingRight: '5px',
		});
		const source = read(element);
		expect(source?.nodes[1]).toBe(link);
		expect(source?.fragments.slice(0, 7)).toMatchObject([
			{
				kind: 'text',
				text: '甲&𠀀',
				size: 16,
				font: { tables: [table, fonts.Kai] },
				fullWidth: true,
			},
			{ kind: 'edge', side: 'start', barrier: false, width: 3 },
			{ text: '乙' },
			{ kind: 'edge', side: 'start', barrier: true, width: 2 },
			{ text: '丙', size: 20, font: { tables: [fonts.Kai, table] }, fullWidth: false },
			{ kind: 'edge', side: 'end', barrier: true, width: 5 },
			{ side: 'end', barrier: false, width: 4 },
		]);
		expect(source?.fragments.slice(7).filter((part) => part.kind === 'text')).toMatchObject([
			{ text: 'cd', code: true },
			{ text: '键', code: true },
			{ text: '丁', code: true },
		]);
		expect(source?.fragments.slice(7).every((part) => part.kind !== 'edge' || part.barrier)).toBe(
			true,
		);
	});
	it('图片、公式、独立行内盒、注音与脚注不展开，保留原有换行', () => {
		const { read, styles } = fixture();
		const element = paragraph(
			'甲<img><span class="md-math-inline">方程</span><b>盒</b><ruby>乙<rt>yi</rt></ruby><sup><a data-footnote-ref>1</a></sup><br>丙',
		);
		const box = element.querySelector('b');
		if (!box) throw new Error();
		styles.set(box, { display: 'inline-block', marginLeft: '3px', marginRight: '2px' });
		expect(read(element)?.fragments).toMatchObject([
			{ text: '甲' },
			...[20, 20, 25, 20].map((width) => ({ kind: 'atom', width, attachPrevious: false })),
			{ kind: 'atom', width: 20, attachPrevious: true },
			{ kind: 'break' },
			{ text: '丙' },
		]);
	});
	it('浮动的外边距盒占三行，百分比缩进只减首行，最后一项重复', () => {
		const { read, styles, layout } = fixture();
		const element = paragraph('  <span class="md-dropcap">甲</span>乙丙丁戊');
		const float = element.querySelector('span');
		if (!float) throw new Error();
		styles.set(element, { textIndent: '10%', paddingLeft: '2px', borderRightWidth: '2px' });
		styles.set(float, {
			cssFloat: 'left',
			display: 'block',
			marginTop: '2px',
			marginBottom: '1px',
			marginRight: '4px',
		});
		const style = layout.style(element);
		const source = read(element);
		expect(source?.float).toBe(float);
		expect(
			geometry(layout, style, contentWidth(layout, element, style), source?.float)?.widths,
		).toEqual([30, 36, 36, 60]);
		expect(geometry(layout, style, 60)?.widths).toEqual([54, 60]);
	});
	it('只给均衡模式注入跨行内边界的词尾', () => {
		const { read } = fixture();
		const element = paragraph('中<a>国</a>人民');
		expect(read(element)?.wordEnds).toBeUndefined();
		element.dataset.typeset = 'balance';
		expect(read(element)).toMatchObject({
			mode: 'balance',
			wordEnds: [
				{ fragment: 2, offset: 1 },
				{ fragment: 4, offset: 2 },
			],
		});
	});
});

describe('原生排版', () => {
	it.each([
		{ letterSpacing: '1px' },
		{ wordSpacing: '-1px' },
		{ textTransform: 'uppercase' },
		{ whiteSpace: 'pre-wrap' },
		{ direction: 'rtl' },
		{ writingMode: 'vertical-lr' },
		{ display: 'none' },
		{ visibility: 'hidden' },
		{ fontSize: '0px' },
	])('拒绝 %o', (style) => {
		const { styles, read } = fixture();
		const element = paragraph();
		styles.set(element, style);
		expect(read(element)).toBeUndefined();
	});
	it.each([
		'汉abcde',
		'甲<div>乙</div>',
		'甲<wbr>乙',
		'甲<input>乙',
		'甲<span lang="en">abc</span>乙',
	])('跳过 %s', (html) => {
		expect(fixture().read(paragraph(html))).toBeUndefined();
	});
	it('按最近的语言和汉字占比决定是否接管，恰好两成可以排', () => {
		const { read } = fixture();
		const element = paragraph('汉 abcd');
		element.lang = 'en-US';
		expect(read(element)).toBeUndefined();
		element.lang = 'ja';
		expect(read(element)).toBeDefined();
	});
	it.each([
		{ cssFloat: 'left' },
		{ display: 'block' },
		{ wordSpacing: '2px' },
		{ whiteSpace: 'nowrap' },
	])('拒绝段中的 %o', (style) => {
		const { styles, read } = fixture();
		const element = paragraph('甲<b>乙</b>丙');
		const child = element.querySelector('b');
		if (!child) throw new Error();
		styles.set(child, style);
		expect(read(element)).toBeUndefined();
	});
	it.each(['0', '-1', 'NaN', 'Infinity', '12'])('非法版心或首行无余地：%s', (width) => {
		const { engine, styles, check, measure } = fixture();
		const element = paragraph('中文ABC');
		element.dataset.width = width;
		styles.set(element, { textIndent: '12px' });
		engine.typeset([element]);
		expect(measure).not.toHaveBeenCalled();
		expect(check).not.toHaveBeenCalled();
	});
	it('启动失败时三个方法都不操作页面', () => {
		const { layout } = fixture();
		const engine = controller({ fonts }, layout, {
			full,
			supported: false,
			justify: true,
			wrapAdjust: false,
		});
		const element = paragraph();
		const html = document.documentElement.innerHTML;
		expect(engine.supported).toBe(false);
		engine.typeset([element]);
		engine.reset([element]);
		engine.watch(document, 'p')();
		expect(document.documentElement.innerHTML).toBe(html);
	});
});

describe('写回与复原', () => {
	it('同一位置合并字形、左右收半、原有空格和补距，断点落到原节点之间', () => {
		const { read } = fixture();
		const element = paragraph('“甲乙” A丙丁');
		const before = element.innerHTML;
		const source = read(element);
		if (!source) throw new Error();
		const plan = planParagraph(prepareParagraph(source.fragments), { widths: 48 });
		function adjust(
			offset: number,
			kind: Adjustment['kind'],
			side: Adjustment['side'],
			delta: number,
		): Adjustment {
			return {
				start: { fragment: 0, offset },
				end: { fragment: 0, offset: offset + 1 },
				kind,
				side,
				delta,
				reason: 'context',
				tier: 0,
			};
		}
		const [first, second] = plan.lines;
		if (!first || !second) throw new Error();
		first.end = { fragment: 0, offset: 2 };
		first.break = 'soft';
		second.end = { fragment: 0, offset: 5 };
		second.break = 'forced';
		for (const line of plan.lines) line.adjustments = [];
		first.adjustments = [adjust(0, 'full-width', 'right', 8), adjust(0, 'punctuation', 'left', -8)];
		second.adjustments = [
			adjust(3, 'punctuation', 'right', -8),
			adjust(4, 'space', 'right', -2),
			adjust(5, 'insert', 'right', 4),
			adjust(5, 'insert', 'right', -1),
		];
		const changes = edits(plan);
		if (!changes) throw new Error();
		const undo = write(element, plan, source.nodes, changes, '1', true);
		expect(element.textContent).toBe(before);
		expect([...element.querySelectorAll('.bt-adjust')].map((node) => node.textContent)).toEqual([
			'“',
			'”',
			' ',
			'A',
		]);
		expect(element.querySelector('.bt-full.bt-start')?.getAttribute('style')).toBeNull();
		expect(element.querySelector('.bt-end')?.textContent).toBe('”');
		expect([...element.querySelectorAll('.bt-space')].map((node) => node.textContent)).toEqual([
			' ',
		]);
		expect(element.querySelector('span.bt-cut:empty')?.nextSibling?.textContent).toBe('乙');
		expect(element.querySelector('.bt-break')?.textContent).toBe('');
		expect(
			[...element.querySelectorAll<HTMLElement>('[style]')].map((node) =>
				node.style.getPropertyValue('--bt-gap'),
			),
		).toEqual(['-2px', '3px']);
		undo();
		expect(element.innerHTML).toBe(before);
	});
	it.each([
		'甲&amp;乙<a href="#a"><em>“丙”</em>ABC</a>丁<br>戊𠀀己👨‍👩‍👧‍👦庚辛壬癸',
		'中文<a>e</a>\u0301汉字测试中文',
		'甲<a>乙</a>丙丁戊己庚辛',
	])('实际方案无损还原 %s', (html) => {
		const { engine } = fixture();
		const element = paragraph(html);
		const wrapper = document.createElement('section');
		element.replaceWith(wrapper);
		wrapper.append(element);
		const before = wrapper.innerHTML;
		const text = element.textContent;
		const link = element.querySelector('a');
		const original = element.firstChild;
		const clicked = vi.fn();
		link?.addEventListener('click', clicked);
		for (const width of ['64', '48', '96']) {
			element.dataset.width = width;
			engine.typeset([element]);
			expect(element.classList.contains('bt-set')).toBe(true);
			expect(element.textContent).toBe(text);
			expect(element.querySelector('a')).toBe(link);
		}
		link?.dispatchEvent(new Event('click'));
		expect(clicked).toHaveBeenCalledOnce();
		engine.reset([element]);
		delete element.dataset.width;
		expect(wrapper.innerHTML).toBe(before);
		expect(element.firstChild).toBe(original);
	});
	it('先读完整批再测词，所有段落写完后才核对，核对完才退回', () => {
		const { engine, layout, measure, check } = fixture();
		const elements = [paragraph('甲乙abc，丙丁'), paragraph('戊己abc，庚辛')];
		const style = vi.spyOn(layout, 'style');
		check.mockImplementation(() => {
			expect(elements.every((element) => element.hasAttribute('data-bt'))).toBe(true);
			return false;
		});
		engine.typeset(elements);
		expect(style.mock.invocationCallOrder.at(-1)).toBeLessThan(
			measure.mock.invocationCallOrder[0] ?? 0,
		);
		expect(measure.mock.calls.map(([, text]) => text)).toEqual(['abc', '，']);
		expect(
			elements.every(
				(element) => element.hasAttribute('data-bt-failed') && !element.querySelector('span'),
			),
		).toBe(true);
		engine.typeset(elements);
		expect(check).toHaveBeenCalledTimes(2);
		check.mockReturnValue(true);
		for (const element of elements) element.dataset.width = '80';
		engine.typeset(elements);
		expect(check).toHaveBeenCalledTimes(4);
		expect(elements.every((element) => !element.hasAttribute('data-bt-failed'))).toBe(true);
	});
	it('选区离开后才排，reset 撤销等候', () => {
		const { engine, check } = fixture();
		const element = paragraph();
		const selection = document.getSelection();
		selection?.selectAllChildren(element);
		engine.typeset([element]);
		expect(check).not.toHaveBeenCalled();
		selection?.removeAllRanges();
		document.dispatchEvent(new Event('selectionchange'));
		expect(check).toHaveBeenCalledOnce();
		selection?.selectAllChildren(element);
		element.dataset.width = '48';
		engine.typeset([element]);
		engine.reset([element]);
		selection?.removeAllRanges();
		document.dispatchEvent(new Event('selectionchange'));
		expect(check).toHaveBeenCalledOnce();
	});
});
