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
	await page.waitForFunction(() => window.typesetReport);
	const report = await page.evaluate(() => window.typesetReport);
	console.log(
		name,
		browser.version(),
		'启动自检',
		report.supported,
		'软断',
		report.softBreak,
		'强断',
		report.forcedBreak,
		'汉字两端对齐',
		report.justify,
		'全宽字形',
		report.fullWidth,
	);
	for (const failure of report.failures) console.error(failure);
	if (
		!report.supported ||
		!report.softBreak ||
		!report.forcedBreak ||
		typeof report.justify !== 'boolean' ||
		!report.rows.length
	)
		process.exitCode = 1;
	for (const row of report.rows) {
		const ok =
			row.planned > 0 &&
			row.planned === row.actual &&
			row.actual === row.rightDelta.length &&
			row.unchanged &&
			!row.fallback &&
			row.overflow <= 0 &&
			(!report.justify ||
				row.rightDelta.every(
					(delta, index) =>
						Number.isFinite(delta) && delta <= 1 && (!row.justify[index] || delta >= -1),
				));
		if (!ok) process.exitCode = 1;
		console.log(
			ok ? '通过' : '失败',
			row.id,
			`${row.planned}/${row.actual} 行`,
			`溢出 ${row.overflow}px`,
			row.fallback ? '退回' : '接管',
			row.rightDelta,
		);
	}
} finally {
	await browser.close();
}
