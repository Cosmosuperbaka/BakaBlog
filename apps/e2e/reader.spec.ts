import { expect, test } from './stage.ts';

const article = '/posts/compose/';
const title = '给博客写一个排版引擎';

test('从首页点进文章，看一条脚注再回来，翻到上一篇', async ({ page }) => {
	await page.goto('/');
	await page.getByRole('link', { name: title, exact: true }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
	await page.getByRole('link', { name: '2', exact: true }).click();
	await expect(page.getByText('TeX 里用的是三次方')).toBeInViewport();
	await page.getByRole('link', { name: '返回第 2 条注释的引用' }).click();
	await expect(page.getByRole('link', { name: '2', exact: true })).toBeInViewport();
	await page.getByRole('link', { name: '上一篇' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('雨停之后去看海');
	await page.goBack();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
});

test('搜一句话，刷新后结果还在，点开就是那一篇', async ({ page }) => {
	await page.goto('/');
	await page.getByRole('link', { name: '搜索' }).click();
	await page.getByRole('searchbox').fill('贪心算法');
	const hit = page.getByRole('main').getByRole('listitem').filter({ hasText: title });
	await expect(hit.locator('mark')).toHaveText('贪心算法');
	await page.reload();
	await hit.getByRole('link').click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
});

test('换成夜间，别的页面和下次打开都记得', async ({ page }) => {
	const paper = () =>
		page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
	await page.goto('/');
	const day = await paper();
	await page.getByRole('button', { name: '换成夜间' }).click();
	await expect(page.getByRole('button', { name: '换成日间' })).toBeVisible();
	const night = await paper();
	expect(night).not.toBe(day);
	await page.getByRole('link', { name: '友链' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('友链');
	expect(await paper()).toBe(night);
	await page.reload();
	expect(await paper()).toBe(night);
	await page.getByRole('button', { name: '换成日间' }).click();
	await expect.poll(paper).toBe(day);
});

test('复制到的代码和页面上的一字不差', async ({ page, context }) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	await page.goto(article);
	const block = page.getByRole('figure', { name: 'TypeScript' });
	await block.getByRole('button', { name: '复制' }).click();
	await expect(block.getByRole('button')).toHaveText('已复制');
	// Windows 的剪贴板用自己的换行。
	const copied = await page.evaluate(() => navigator.clipboard.readText());
	expect(copied.replaceAll('\r\n', '\n')).toBe(
		(await block.locator('code').textContent())?.trimEnd(),
	);
});

test('没有脚本也读得完，用不了的按钮不摆出来', async ({ browser }) => {
	const page = await browser.newPage({ javaScriptEnabled: false });
	await page.goto(article);
	await expect(page.locator('.prose')).toHaveCSS('opacity', '1');
	await expect(page.getByText('退回原生排版并不丢人')).toBeVisible();
	await expect(page.locator('noscript p')).toHaveText(/留言要用到脚本/);
	await expect(page.locator('noscript p')).toBeVisible();
	await expect(page.getByRole('button')).toHaveCount(0);
	await page.close();
});

for (const width of [1280, 390])
	test(`${width} 宽：正文都由引擎排，字一个不多一个不少，选中复制也不带换行`, async ({
		page,
		browser,
	}) => {
		const plain = await browser.newPage({ javaScriptEnabled: false });
		await plain.goto(article);
		await page.setViewportSize({ width, height: 800 });
		await page.goto(article);
		await expect(page.locator('.prose p.bt-set').first()).toBeVisible();
		await expect(page.locator('.prose p:not(.bt-set, .md-pull p, .md-poem p)')).toHaveCount(0);
		expect(await page.locator('.prose').textContent()).toBe(
			await plain.locator('.prose').textContent(),
		);
		const paragraph = page.locator('.prose p', { hasText: '这里最容易出错的是字宽' });
		expect(await paragraph.locator('.bt-break').count()).toBeGreaterThan(0);
		expect(
			await paragraph.evaluate((node) => {
				getSelection()?.selectAllChildren(node);
				return getSelection()?.toString();
			}),
		).toBe(await paragraph.textContent());
		const overflow = await page.evaluate(
			() => document.documentElement.scrollWidth - document.documentElement.clientWidth,
		);
		expect(overflow).toBe(0);
		await plain.close();
	});
