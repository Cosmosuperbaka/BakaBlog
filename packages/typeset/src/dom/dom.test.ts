// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { markup, page } from '../../fixtures/page.ts';
import { random } from '../../fixtures/paragraph.ts';
import { controller, type TypesetterOptions } from './controller.ts';
import { browserLayout } from './layout.ts';
import { beside, contentWidth, frame, readSource } from './read.ts';

const story =
	'傍晚的风从江面上吹过来，带着一点潮湿的气味。岸边的灯一盏一盏亮起，远处的货船鸣了一声笛。';
function paragraph(html = story, width = 105) {
	const element = document.createElement('p');
	element.dataset.width = String(width);
	element.innerHTML = html;
	document.body.append(element);
	return element;
}
function setup(options: TypesetterOptions = {}, pageOptions?: Parameters<typeof page>[0]) {
	const fake = page(pageOptions);
	return { ...fake, engine: controller(options, fake.layout) };
}
const lines = (element: Element) => {
	const copy = element.cloneNode(true) as Element;
	for (const marker of copy.querySelectorAll('.bt-break,br')) marker.replaceWith('|');
	return copy.textContent.split('|');
};
const select = (element?: Element) => {
	if (element) document.getSelection()?.selectAllChildren(element);
	else document.getSelection()?.removeAllRanges();
	document.dispatchEvent(new Event('selectionchange'));
};

afterEach(() => {
	select();
	document.body.replaceChildren();
	document.head.replaceChildren();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

describe('读取', () => {
	const read = (html: string, styles: [string, Record<string, string>][] = [], atoms?: string) => {
		const fake = page(),
			element = paragraph(html);
		for (const [selector, style] of styles)
			for (const node of [element, ...element.querySelectorAll(selector)])
				if (node.matches(selector)) fake.styles.set(node, style);
		return readSource(element, fake.layout.style(element), fake.layout, atoms);
	};
	const fragments = (...args: Parameters<typeof read>) => {
		const source = read(...args);
		if (typeof source === 'string') throw new Error(source);
		return source.fragments;
	};

	it('行内元素读成开始边、文字、结束边，字号、语言与代码随祖先', () => {
		const list = fragments('甲<em>乙<code lang="en">x</code></em>', [
			['code', { paddingLeft: '3px', paddingRight: '3px', fontSize: '9px' }],
		]);
		expect(list.map(({ kind }) => kind)).toEqual([
			'text',
			'edge',
			'text',
			'edge',
			'text',
			'edge',
			'edge',
		]);
		expect(list[1]).toMatchObject({ side: 'start', width: 0, barrier: false });
		expect(list[3]).toMatchObject({ side: 'start', width: 3, barrier: true });
		expect(list[4]).toMatchObject({ text: 'x', size: 9, code: true, lang: 'en' });
		expect(list[2]).not.toHaveProperty('code');
	});
	it('页面自带的字距、词距与不换行带进片段', () => {
		const list = fragments('甲<span>乙</span><span>丙</span>', [
			['p', { letterSpacing: '1px', wordSpacing: '2px' }],
			['span', { whiteSpace: 'nowrap' }],
		]);
		expect(list[0]).toMatchObject({ tracking: 1, spacing: 2 });
		expect(list[2]).toMatchObject({ nowrap: 1 });
		expect(list[5]).toMatchObject({ nowrap: 2 });
	});
	it('图片、注音、表单、行内块与指定的元素当成整块，脚注跟着前一个字', () => {
		const kinds = (html: string, ...rest: [[string, Record<string, string>][]?, string?]) =>
			fragments(html, ...rest).map(({ kind }) => kind);
		for (const html of [
			'<img width="9">',
			'<ruby>尉<rt>wei</rt></ruby>',
			'<input>',
			'<math>x</math>',
		])
			expect(kinds(`甲${html}`), html).toEqual(['text', 'atom']);
		expect(kinds('甲<b>乙</b>', [['b', { display: 'inline-block' }]])).toEqual(['text', 'atom']);
		expect(kinds('甲<i class="formula">乙</i>', [], '.formula')).toEqual(['text', 'atom']);
		expect(fragments('甲<sup><a data-footnote-ref href="#">1</a></sup>')[1]).toMatchObject({
			kind: 'atom',
			attachPrevious: true,
		});
	});
	it('看不见的与脱离文档流的元素不占位置，display: contents 只看里面', () => {
		const texts = fragments('甲<i>乙</i><b>丙</b><u>丁</u>', [
			['i', { display: 'none' }],
			['b', { position: 'absolute' }],
			['u', { display: 'contents' }],
		]);
		expect(texts.map((item) => item.kind === 'text' && item.text)).toEqual(['甲', '丁']);
	});
	it.each([
		['', [], 'empty'],
		['甲', [['p', { display: 'flex' }]], 'display'],
		['甲', [['p', { direction: 'rtl' }]], 'direction'],
		['甲', [['p', { writingMode: 'vertical-rl' }]], 'direction'],
		['甲', [['p', { whiteSpace: 'pre-wrap' }]], 'white-space'],
		['甲<b>乙</b>', [['b', { whiteSpace: 'pre' }]], 'white-space'],
		['甲<div>乙</div>', [], 'block-child'],
		['甲<b>乙</b>', [['b', { cssFloat: 'left' }]], 'float'],
		['<b>乙</b>甲', [['b', { cssFloat: 'right' }]], 'float'],
	] as [string, [string, Record<string, string>][], string][])(
		'不接管：%s %j → %s',
		(html, styles, reason) => {
			// 只比较字符串：断言失败时打印整棵节点树会卡死。
			const result = read(html, styles);
			expect(typeof result === 'string' ? result : '接管').toBe(reason);
		},
	);
	it('行宽按内容盒算；首行缩进与段首浮动只占前几行', () => {
		const { layout, styles } = page();
		const element = paragraph('<b>首</b>甲乙', 200);
		styles.set(element, {
			boxSizing: 'border-box',
			paddingLeft: '10px',
			borderRightWidth: '5px',
			textIndent: '10%',
			lineHeight: '20px',
		});
		const style = layout.style(element);
		expect(contentWidth(style)).toBe(185);
		expect(frame(style, 185)).toEqual({ widths: [166.5, 185], starts: [18.5, 0] });
		const float = element.querySelector('b') as HTMLElement;
		Object.defineProperties(float, { offsetHeight: { value: 41 } });
		styles.set(float, { marginBottom: '1px' });
		expect(beside(layout, style, float)).toBe(5);
		expect(frame(style, 185, [68.5, 50, 0, 0])).toEqual({
			widths: [116.25, 134.75, 185],
			starts: [68.5, 50, 0],
		});
		// 浏览器说第三行也被挡住，就照它说的排。
		expect(frame(style, 185, [68.5, 50, 50, 0])?.starts).toEqual([68.5, 50, 50, 0]);
		expect(frame(style, 185, [18.5, 0, 0])).toEqual({ widths: [166.5, 185], starts: [18.5, 0] });
		expect(frame(style, 185, [190, 0])).toBeUndefined();
	});
});

describe('写回与还原', () => {
	it('原文一字不差，各行都有自己的换行标记，还原后和原来一样', () => {
		const { engine } = setup();
		const element = paragraph();
		const before = element.outerHTML;
		engine.typeset([element]);
		const { plan, error, rounds, status } = engine.inspect(element) ?? {};
		expect(status).toBe('set');
		expect(element.textContent).toBe(story);
		expect(element.querySelectorAll('.bt-break')).toHaveLength((plan?.lines.length ?? 0) - 1);
		expect(error).toBeLessThan(1e-3);
		expect(rounds).toBe(0);
		engine.reset([element]);
		expect(element.outerHTML).toBe(before);
		expect(element.childNodes).toHaveLength(1);
		expect(engine.inspect(element)).toBeUndefined();
	});
	it('随机嵌套的段落：每行右缘与规划一致，还原后逐字节相同', () => {
		const source = random(3);
		const { engine, measure } = setup();
		for (let i = 0; i < 250; i++) {
			const element = paragraph(markup(source), 60 + source.int(160));
			if (source.next() < 0.3) element.className = source.pick(['lead', ' a  b ', '']);
			const before = element.outerHTML,
				content = element.textContent;
			engine.typeset([element]);
			const { status, reason, plan, error } = engine.inspect(element) ?? {};
			if (status === 'skipped') expect(reason).toBe('empty');
			else {
				expect(error, `第 ${i} 段 ${before}`).toBeLessThan(0.01);
				const widths = [...measure(element).values()];
				plan?.lines.forEach((line, row) => {
					expect(widths[row], `第 ${i} 段第 ${row} 行 ${before}`).toBeCloseTo(
						line.used + (line.hyphen?.outdent ?? line.outdent),
						1,
					);
				});
			}
			expect(element.textContent).toBe(content);
			engine.reset([element]);
			expect(element.outerHTML).toBe(before);
			element.remove();
		}
	});
	it('手动重排会重新读取内容；宽度为零的段落先不动', () => {
		const { engine } = setup();
		const element = paragraph('甲乙丙');
		engine.typeset([element]);
		element.textContent = story;
		engine.typeset([element]);
		expect(element.textContent).toBe(story);
		expect(lines(element).length).toBeGreaterThan(2);
		const hidden = paragraph(story, 0);
		engine.typeset([hidden]);
		expect(engine.inspect(hidden)).toEqual({ status: 'skipped', reason: 'narrow' });
		expect(hidden.querySelector('.bt-break')).toBeNull();
	});
	it('data-typeset 逐段指定排法', () => {
		const { engine } = setup();
		const element = paragraph();
		element.dataset.typeset = 'ragged';
		engine.typeset([element]);
		expect(engine.inspect(element)?.plan?.lines.every((line) => line.looseness === 0)).toBe(true);
	});
	it('断词补的连字符不进入原文', () => {
		const { engine } = setup({ hyphenate: (word) => (word === 'typography' ? [2, 5, 7] : []) });
		const element = paragraph('a fine typography here', 60);
		engine.typeset([element]);
		expect(element.querySelector('.bt-hyphen')).toBeTruthy();
		expect(element.textContent).toBe('a fine typography here');
		expect(engine.inspect(element)?.error).toBeLessThan(1e-3);
	});
});

describe('按实际版面校正', () => {
	it('字宽和画布量的不一样时，复核一次就对齐，后面的段落不必再重写', () => {
		const { engine } = setup({}, { drift: (text) => (text === 'office' ? -2 : 0) });
		const [first, second] = [0, 1].map(() =>
			paragraph('去 office 的路上遇到一只橘猫，它跟了我大半条街。', 105),
		);
		if (!first || !second) throw new Error();
		engine.typeset([first]);
		expect(engine.inspect(first)).toMatchObject({ status: 'set', rounds: 1 });
		expect(engine.inspect(first)?.error).toBeLessThan(1e-3);
		engine.typeset([second]);
		expect(engine.inspect(second)).toMatchObject({ rounds: 0 });
	});
	it('不是字宽造成的误差按行补偿', () => {
		const fake = page();
		const { lineEnd } = fake.layout;
		fake.layout.lineEnd = (marker) => lineEnd(marker) + 0.5;
		const engine = controller({}, fake.layout),
			element = paragraph();
		engine.typeset([element]);
		expect(engine.inspect(element)?.error).toBeLessThan(0.2);
		expect(element.textContent).toBe(story);
	});
	it('差得不多就保持接管并如实报告，差得离谱就还原成原来的样子', () => {
		for (const [step, status] of [
			[0.12, 'set'],
			[7, 'skipped'],
		] as const) {
			const fake = page();
			const { lineEnd } = fake.layout;
			let jitter = 0;
			fake.layout.lineEnd = (marker) => lineEnd(marker) + step * jitter++;
			const engine = controller({}, fake.layout),
				element = paragraph(),
				original = element.outerHTML;
			engine.typeset([element]);
			const result = engine.inspect(element);
			expect(result?.status).toBe(status);
			if (status === 'set') expect(result?.error).toBeGreaterThan(0.2);
			else {
				expect(result?.reason).toBe('mismatch');
				expect(element.outerHTML).toBe(original);
			}
		}
	});
	it.each(['center', 'right'])('text-align: %s 的段落保持原来的对齐，不拉齐两端', (textAlign) => {
		const { engine, styles } = setup(),
			element = paragraph();
		styles.set(element, { textAlign });
		engine.typeset([element]);
		const result = engine.inspect(element);
		expect(result).toMatchObject({ status: 'set', rounds: 0 });
		expect(result?.plan?.lines.some(({ used }) => used < 100)).toBe(true);
	});
	it.each([
		[2, 2, 0],
		[3, 3, 0],
		// 某一行更高时，写完才看得出浮动旁边多了或少了一行。
		[2, 3, 1],
		[3, 2, 1],
	])('段首浮动预计挡 %i 行、实际挡 %i 行，以实际为准', (expected, lines, rounds) => {
		const { engine, styles, layout } = setup(),
			element = paragraph(`<b data-width="35" data-lines="${lines}">首</b>${story}`, 165);
		const float = element.querySelector('b') as HTMLElement;
		styles.set(float, { cssFloat: 'left' });
		// 取整后的高度看不出第三行被压住。
		Object.defineProperties(float, { offsetHeight: { value: 40 } });
		layout.lineStarts = (items) =>
			items.map(({ count }) =>
				Array.from({ length: count }, (_, line) => (line < expected ? 35 : 0)),
			);
		engine.typeset([element]);
		const result = engine.inspect(element);
		expect(result).toMatchObject({ status: 'set', rounds });
		const used = result?.plan?.lines.slice(0, -1).map((line) => Math.round(line.used));
		expect(used).toEqual(used?.map((_, line) => (line < lines ? 130 : 165)));
	});
});

describe('选区', () => {
	it('选着文字的段落等选区离开再排，中途撤销就不排了', () => {
		const { engine } = setup();
		const [first, second] = [paragraph(), paragraph()];
		// happy-dom 的 containsNode 把选区外的节点也算进来。
		vi.spyOn(Selection.prototype, 'containsNode').mockReturnValue(false);
		select(first);
		engine.typeset([first, second]);
		expect(engine.inspect(first)).toEqual({ status: 'waiting' });
		expect(engine.inspect(second)?.status).toBe('set');
		select();
		expect(engine.inspect(first)?.status).toBe('set');
		select(second);
		engine.typeset([second]);
		engine.reset([second]);
		select();
		expect(engine.inspect(second)).toBeUndefined();
	});
});

/** 替换掉观察器与调度，按需触发。 */
function observers() {
	type Callback = (entries: unknown[]) => void;
	const callbacks: Record<string, Callback> = {};
	const observed = new Set<Element>();
	const stub = (name: string) =>
		class {
			constructor(callback: Callback) {
				callbacks[name] = callback;
			}
			observe(element: Element) {
				observed.add(element);
			}
			unobserve(element: Element) {
				observed.delete(element);
			}
			disconnect() {
				observed.clear();
			}
		};
	vi.stubGlobal('IntersectionObserver', stub('intersection'));
	vi.stubGlobal('ResizeObserver', stub('resize'));
	const frames: (() => void)[] = [],
		idles: (() => void)[] = [];
	vi.stubGlobal('requestAnimationFrame', (run: () => void) => frames.push(run));
	vi.stubGlobal('cancelAnimationFrame', () => undefined);
	window.requestIdleCallback = ((run: (deadline: IdleDeadline) => void) =>
		idles.push(() => run({ didTimeout: true, timeRemaining: () => 10 }))) as never;
	window.cancelIdleCallback = () => undefined;
	const fonts = new EventTarget();
	Object.defineProperty(document, 'fonts', { value: fonts, configurable: true });
	const drain = (queue: (() => void)[]) => {
		while (queue.length) queue.shift()?.();
	};
	return {
		observed,
		frame: () => drain(frames),
		idle: () => drain(idles),
		show: (target: Element, isIntersecting = true) =>
			callbacks.intersection?.([{ target, isIntersecting }]),
		width: (element: HTMLElement, width: number) => {
			element.dataset.width = String(width);
			callbacks.resize?.([{ target: element, contentRect: { width } }]);
		},
		load: (...families: string[]) =>
			fonts.dispatchEvent(
				Object.assign(new Event('loadingdone'), {
					fontfaces: families.map((family) => ({ family })),
				}),
			),
	};
}
const mutated = () => new Promise((resolve) => setTimeout(resolve));

describe('跟踪', () => {
	const place = (element: Element, top: number) =>
		vi.spyOn(element, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, top, 105, 60));

	it('首屏附近当场排好，远处的等空闲，停止后全部还原', () => {
		const events = observers(),
			{ engine } = setup();
		const near = paragraph(),
			far = Array.from({ length: 30 }, () => paragraph());
		place(near, 100);
		for (const element of far) place(element, 9000);
		const stop = engine.watch(document, 'p');
		expect(near.dataset.bt).toBeTruthy();
		expect(far.some((element) => element.dataset.bt)).toBe(false);
		for (const element of far) events.show(element, false);
		events.idle();
		expect(far.every((element) => element.dataset.bt)).toBe(true);
		stop();
		expect(near.outerHTML).toBe(`<p data-width="105">${story}</p>`);
		expect(events.observed.size).toBe(0);
		expect(document.head.children).toHaveLength(0);
	});
	it('后来加进来的段落不等下一帧，当场排好', async () => {
		const events = observers(),
			{ engine } = setup();
		const stop = engine.watch(document, 'p');
		const [late, hidden] = [paragraph(), paragraph()];
		place(late, 100);
		await mutated();
		expect(late.dataset.bt).toBeTruthy();
		// 还没有大小的等看得见再说。
		expect(hidden.dataset.bt).toBeUndefined();
		events.show(hidden);
		events.frame();
		expect(hidden.dataset.bt).toBeTruthy();
		stop();
	});
	it('换宽后先排近处；没轮到的段落用样式规则交还给浏览器', () => {
		const events = observers(),
			{ engine } = setup();
		const [near, far] = [paragraph(), paragraph()];
		place(near, 100);
		place(far, 100);
		const stop = engine.watch(document, 'p');
		events.show(near);
		events.show(far, false);
		const rule = document.head.querySelector('style'),
			first = near.dataset.bt;
		events.width(near, 105);
		events.frame();
		expect(rule?.textContent).toBe('');
		expect(near.dataset.bt).toBe(first);
		events.width(near, 84);
		events.width(far, 84);
		expect(rule?.textContent).toContain('white-space:normal');
		events.frame();
		expect(near.dataset.bt).not.toBe(first);
		expect(far.dataset.bt).toBe(first);
		expect(rule?.textContent).toContain(`:not([data-bt="${near.dataset.bt}"])`);
		events.idle();
		expect(far.dataset.bt).toBe(near.dataset.bt);
		expect(engine.inspect(near)?.plan?.lines[0]?.available).toBe(84);
		stop();
	});
	it('宽度带小数时，首次尺寸通知和计算样式差一丝不算换宽', () => {
		const events = observers(),
			{ engine } = setup();
		const element = paragraph(story, 105.312);
		place(element, 100);
		const stop = engine.watch(document, 'p');
		events.show(element);
		events.frame();
		const rule = document.head.querySelector('style');
		events.width(element, 105.3125);
		expect(rule?.textContent).toBe('');
		events.width(element, 105.328125);
		expect(rule?.textContent).not.toBe('');
		stop();
	});
	it('重排带首字下沉的段落时，先撤掉旧的一版再量首字旁边的行', () => {
		const events = observers(),
			{ engine, styles, layout } = setup(),
			element = paragraph(`<b data-width="35" data-lines="2">首</b>${story}`);
		styles.set(element.querySelector('b') as Element, { cssFloat: 'left' });
		const { lineStarts } = layout,
			dirty: boolean[] = [];
		layout.lineStarts = (items) => {
			dirty.push('bt' in element.dataset);
			return lineStarts(items);
		};
		place(element, 165);
		const stop = engine.watch(document, 'p');
		events.show(element);
		events.frame();
		events.width(element, 145);
		events.frame();
		expect(dirty).toEqual([false, false]);
		expect(engine.inspect(element)?.status).toBe('set');
		stop();
	});
	it('用到的字体晚到才重排，无关的字体不理会', () => {
		const events = observers(),
			{ engine } = setup();
		const element = paragraph();
		place(element, 100);
		const stop = engine.watch(document, 'p');
		events.show(element);
		events.frame();
		const first = element.dataset.bt;
		events.load('Icons');
		events.frame();
		expect(element.dataset.bt).toBe(first);
		events.load('"Baka Serif"');
		events.frame();
		expect(element.dataset.bt).not.toBe(first);
		stop();
	});
	it('选区离开后按最新的宽度排', () => {
		const events = observers(),
			{ engine } = setup();
		const element = paragraph();
		place(element, 100);
		select(element);
		const stop = engine.watch(document, 'p');
		events.show(element);
		events.width(element, 105);
		events.width(element, 84);
		events.frame();
		expect(element.dataset.bt).toBeUndefined();
		select();
		events.frame();
		expect(engine.inspect(element)?.plan?.lines[0]?.available).toBe(84);
		stop();
	});
	it.each([true, false])('整块替换后清理旧段落、接管新段落，影子树：%s', async (shadow) => {
		const events = observers(),
			{ engine } = setup();
		const host = document.createElement('div');
		document.body.append(host);
		const root = shadow ? host.attachShadow({ mode: 'open' }) : host;
		const section = document.createElement('section'),
			first = paragraph();
		section.append(first);
		root.append(section);
		const stop = engine.watch(root, 'section p');
		expect((shadow ? root : document.head).querySelector('style')).toBeTruthy();
		events.show(first);
		events.frame();
		expect(first.dataset.bt).toBeTruthy();
		const next = document.createElement('section'),
			second = paragraph();
		next.append(second);
		section.replaceWith(next);
		await mutated();
		expect(first.dataset.bt).toBeUndefined();
		expect(events.observed).toEqual(new Set([second]));
		events.show(second);
		events.frame();
		expect(second.dataset.bt).toBeTruthy();
		stop();
	});
});

describe('浏览器量宽', () => {
	it('按页面样本挑垫字，换算大小写，认出能换全宽的标点', () => {
		// 画布单独量数字时用了另一种字形，垫一个西文字母才和页面一致。
		const measured: string[] = [];
		const context = {
			measureText(text: string) {
				measured.push(text);
				const latin = text.startsWith('n\u200d');
				return {
					width: [...text].length * (latin || /[A-Z]/u.test(text) ? 5 : 8) - (latin ? 5 : 0),
				};
			},
		};
		vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never);
		vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
			this: HTMLElement,
		) {
			const { length } = [...(this.textContent ?? '')];
			const full = this.style.fontVariantEastAsian === 'full-width' && this.textContent !== '’';
			return new DOMRect(0, 0, length * (full ? 16 : 5), 20);
		});
		const layout = browserLayout();
		const key = {
			font: '16px serif',
			lang: 'en',
			kerning: 'auto',
			caps: 'normal',
			transform: 'uppercase',
		};
		expect(layout.fullWidth(key)).toBe('—“”‘');
		expect(layout.font(key).measure('river', 16)).toBe(25);
		expect(measured).toContain('RIVER');
		expect(layout.font(key).measure('15', 16)).toBe(10);
		expect(measured.at(-2)).toBe('n\u200d15');
		expect(layout.font(key)).toBe(layout.font({ ...key }));
	});
});
