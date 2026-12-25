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
	// 摘录也由引擎来排。
	await expect(hit.locator('.hit__excerpt')).toHaveAttribute('data-pz', /./u);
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

test('读到一半刷新，直接停在原处，不先落到别处再跳回来', async ({ page }) => {
	await page.addInitScript(() => {
		const seen: number[] = [];
		addEventListener('scroll', () => seen.push(Math.round(scrollY)));
		Object.assign(window, { seen });
	});
	await page.goto('/posts/sampler/');
	const seen = () => page.evaluate(() => (window as unknown as { seen: number[] }).seen);
	// 字体可能比 load 晚到，换上时上面的内容会挪几个像素：到齐了再滚，和刷新前那一刻比。
	await page.evaluate(() => document.fonts.ready.then(() => {}));
	await page.evaluate(() => scrollTo({ top: 3000, behavior: 'instant' }));
	await expect.poll(seen).toContain(3000);
	const before = await page.evaluate(() => Math.round(scrollY));
	await page.reload();
	await expect.poll(seen).toEqual([before]);
});

test('代码里的空行也占满一行，行号不挤在一起', async ({ page }) => {
	await page.goto('/posts/sampler/');
	const lines = page.getByRole('figure', { name: 'TypeScript' }).locator('.line');
	const tops = await lines.evaluateAll((all) =>
		all.map((line) => line.getBoundingClientRect().top),
	);
	expect(await lines.nth(2).textContent()).toBe('');
	const gaps = tops.slice(1).map((top, i) => top - (tops[i] ?? 0));
	expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(1);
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

test('手机上宽表格横着滑，还有内容的那一侧淡出去', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 800 });
	await page.goto(article);
	const table = page.locator('.md-table').first();
	/** 样式压缩以后动画还在不在，只有在构建出来的页面里才看得出。 */
	const faded = () =>
		table.evaluate((element) => {
			const { maskImage } = getComputedStyle(element);
			return { left: maskImage.includes(') 32px'), right: maskImage.includes('100% - 32px') };
		});
	await expect.poll(faded).toEqual({ left: false, right: true });
	await table.evaluate((element) => element.scrollTo(element.scrollWidth, 0));
	await expect.poll(faded).toEqual({ left: true, right: false });
	// 滑不动的不加遮罩，遮罩会裁掉边线。
	await expect(page.locator('.md-math').first()).toHaveCSS('mask-image', 'none');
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

for (const path of [article, '/posts/sampler/'])
	for (const width of [1280, 390])
		test(`${path} 在 ${width} 宽下都由引擎排：行尾对齐，字不多不少，选中复制不带换行`, async ({
			page,
			browser,
		}) => {
			const plain = await browser.newPage({ javaScriptEnabled: false });
			await plain.goto(path);
			await page.setViewportSize({ width, height: 800 });
			await page.goto(path);
			const prose = page.locator('.prose');
			await expect(prose.locator('p.pz-set').first()).toBeVisible();
			await expect(
				prose.locator(
					':is(p:not(.md-pull p, .md-poem p), li:not(:has(> :is(p, ul, ol)))):not(.pz-set)',
				),
			).toHaveCount(0);
			const text = await plain.locator('.prose').textContent();
			expect(await prose.textContent()).toBe(text);

			// 行尾的西文标点会往外伸一点；拆不开的长串放不下时，上一行索性留短，差出一个字以上。
			// 除此之外都要齐平，差几个像素就是没排准。字体晚到会整页重排，等它排完再量。
			const uneven = () =>
				prose.evaluate((root) =>
					[...root.querySelectorAll('.pz-break')]
						.map((line) => {
							const block = line.closest('.pz-set') as HTMLElement;
							const { paddingRight } = getComputedStyle(block);
							const edge = block.getBoundingClientRect().right - Number.parseFloat(paddingRight);
							return (line.getClientRects()[0]?.right ?? Number.NaN) - edge;
						})
						.filter((offset) => !(offset < -17 || (offset > -0.5 && offset < 6))),
				);
			expect(await prose.locator('.pz-break').count()).toBeGreaterThan(0);
			await expect.poll(uneven).toEqual([]);

			const { copied, written, overflow } = await prose.evaluate((root) => {
				// 换行和注音的括号本来就不会照样复制，不拿它们来比。
				const longest = [...root.querySelectorAll('p.pz-set:not(:has(br, ruby))')].reduce((a, b) =>
					(a.textContent ?? '').length > (b.textContent ?? '').length ? a : b,
				);
				getSelection()?.selectAllChildren(longest);
				const { scrollWidth, clientWidth } = document.documentElement;
				return {
					copied: getSelection()?.toString(),
					written: longest.textContent,
					overflow: scrollWidth - clientWidth,
				};
			});
			expect(copied).toBe(written);
			expect(overflow).toBe(0);
			await plain.close();
		});
