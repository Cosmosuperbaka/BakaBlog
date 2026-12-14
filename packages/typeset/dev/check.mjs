import { createRequire } from 'node:module';

const [name, url] = process.argv.slice(2);
if (!url || !['chrome', 'chromium', 'firefox', 'webkit'].includes(name)) {
	throw new Error(
		'用法：node dev/check.mjs chrome|chromium|firefox|webkit 样张地址（需要 playwright-core）',
	);
}
const playwright = createRequire(import.meta.url)('playwright-core');
const browser = await (name === 'chrome'
	? playwright.chromium.launch({ channel: 'chrome' })
	: playwright[name].launch());
try {
	const page = await browser.newPage({ viewport: { width: 1800, height: 1000 } });
	page.on('pageerror', (error) => {
		console.error(error);
		process.exitCode = 1;
	});
	await page.goto(url);
	for (const width of [1800, 1440, 1280, 1100, 1056, 860, 768, 504, 390]) {
		await page.setViewportSize({ width, height: 1000 });
		await page.waitForFunction((width) => window.typesetReport?.viewport === width, width);
		const report = await page.evaluate(() => {
			const result = window.typesetReport;
			const failures = [...result.failures];
			for (const family of ['Baka Serif', 'Baka Kai'])
				if (!result.fullWidth.includes(family)) failures.push(`${family} 缺少全宽字形`);
			if (!result.justify && !result.manual) failures.push('汉字均排不可用');
			const quotes = document.querySelector('#quotes .engine');
			if (
				quotes?.querySelectorAll('.bt-full').length !== 7 ||
				quotes.querySelector('.bt-full.bt-start')?.textContent !== '“'
			)
				failures.push('引号与间隔号应按全宽处理，行首左引号收半');
			for (const span of document.querySelectorAll('.engine .bt-full[data-bt-glyph]')) {
				const glyph = getComputedStyle(span, '::before');
				const size = Number.parseFloat(getComputedStyle(span).fontSize);
				if (
					span.dataset.btGlyph !== `${span.textContent}\u2060` ||
					glyph.content === 'none' ||
					!(Math.abs(Number.parseFloat(glyph.width) - size) <= 0.25)
				)
					failures.push(`生成的全宽字形应占一个字宽：${span.outerHTML}`);
			}
			if (document.querySelectorAll('#boundary .engine .bt-cut').length !== 1)
				failures.push('数字样文缺少唯一的软断点');
			for (const selector of [
				'#emphasis .engine em',
				'#link .engine a',
				'#end-em .engine em',
				'#end-link .engine a',
				'#end-code .engine code',
				'#url .engine a',
				'#math .engine .md-math-inline',
			]) {
				const element = document.querySelector(selector);
				if (!element || getComputedStyle(element).whiteSpace !== 'nowrap')
					failures.push(`应保持不换行：${selector}`);
			}
			for (const span of document.querySelectorAll('.engine .bt-adjust')) {
				if (getComputedStyle(span).whiteSpace !== 'nowrap')
					failures.push(`挤压节点应保持不换行：${span.outerHTML}`);
			}
			for (const cut of document.querySelectorAll('.engine:not(:has(.md-dropcap)) .bt-cut')) {
				const spaced = Number.parseFloat(getComputedStyle(cut, '::before').wordSpacing) > 0;
				if (spaced !== result.spaceCut) failures.push(`软断点词距与探针不符：${cut.outerHTML}`);
			}
			// 首字把第二行推到下方时，总行数可能仍对，整段会多出一截高度。
			const dropcap = document.querySelector('#dropcap .engine');
			const lines = result.rows.find((row) => row.id === 'dropcap')?.planned;
			if (
				!dropcap ||
				!lines ||
				Math.abs(
					dropcap.getBoundingClientRect().height -
						lines * Number.parseFloat(getComputedStyle(dropcap).lineHeight),
				) > 1
			)
				failures.push('浮动首字旁的行没有按原行高接排');
			for (const id of ['end-em', 'end-link', 'end-code']) {
				const end = document.querySelector(`#${id} .engine`);
				if (
					end?.querySelectorAll('.bt-cut').length !== 1 ||
					end.lastChild?.nodeType !== Node.ELEMENT_NODE
				)
					failures.push(`${id} 应有一个软断点，且以行内元素收尾`);
			}
			const formula = document.querySelector('#katex .engine .md-math-inline');
			const planned = result.rows.find((row) => row.id === 'katex')?.atomWidths[0];
			if (
				!formula?.querySelector('.katex-html') ||
				!planned ||
				formula.getClientRects().length !== 1 ||
				Math.abs(planned - formula.getBoundingClientRect().width) > 1
			)
				failures.push('行内公式必须完整显示，计划宽度与实宽之差须在 1px 内');
			return { ...result, failures };
		});
		console.log(
			name,
			browser.version(),
			width,
			'段数',
			report.rows.length,
			'启动自检',
			report.supported,
			'软断',
			report.softBreak,
			'强断',
			report.forcedBreak,
			'汉字两端对齐',
			report.justify,
			'补均排',
			report.manual,
			'软断点加词距',
			report.spaceCut,
			'全宽字形',
			report.fullWidth,
		);
		for (const failure of report.failures) console.error(failure);
		if (
			!report.supported ||
			!report.softBreak ||
			!report.forcedBreak ||
			typeof report.justify !== 'boolean' ||
			typeof report.spaceCut !== 'boolean' ||
			report.failures.length ||
			!report.rows.length
		)
			process.exitCode = 1;
		for (const row of report.rows) {
			const ok =
				row.planned > 0 &&
				row.planned === row.actual &&
				row.actual === row.rightDelta.length &&
				row.unchanged &&
				row.aligned &&
				!row.fallback &&
				row.overflow <= 0 &&
				(!(report.justify || report.manual) ||
					row.rightDelta.every(
						(delta, index) =>
							Number.isFinite(delta) && delta <= 1 && (!row.justify[index] || delta >= -1),
					));
			if (!ok) process.exitCode = 1;
			if (ok && width !== 1800) continue;
			console.log(
				ok ? '通过' : '失败',
				row.id,
				`${row.planned}/${row.actual} 行`,
				`溢出 ${row.overflow}px`,
				row.fallback ? '退回' : row.aligned ? '接管' : '断点偏移',
				row.rightDelta,
			);
		}
	}
} finally {
	await browser.close();
}
