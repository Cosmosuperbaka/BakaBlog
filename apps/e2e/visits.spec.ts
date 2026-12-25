import { buildPath, routes, visitReportSchema } from '@bakablog/contract';
import { devices, type Page } from '@playwright/test';
import { environment, expect, test } from './stage.ts';

// 无头浏览器自己的标识会被当成爬虫，不记；别的测试打开的页面因此也不算在内。
test.use({ userAgent: devices['Desktop Chrome'].userAgent });

const article = '/posts/compose/';

/** 打开一页，等它报完这次打开。 */
async function open(page: Page, path: string, options = {}) {
	const reported = page.waitForResponse(environment.cms + routes.visitStart.path);
	await page.goto(environment.site + path, options);
	expect((await reported).status()).toBe(204);
}

test('读者读完一篇再走，后台看得到；站主自己看不算', async ({ admin, page }) => {
	async function report() {
		const url = `${environment.cms}${buildPath('visitReport')}?range=today`;
		return visitReportSchema.parse(await (await admin.request.get(url)).json());
	}
	await open(admin, article);
	expect((await report()).totals.views).toBe(0);

	// 停留按页面的钟算，拨快就行，不必真的等。
	await page.clock.install();
	await open(page, article, { referer: 'https://www.zhihu.com/question/1?from=2' });
	await page.clock.fastForward(40_000);
	const end = page.getByRole('list', { name: '标签' });
	await page.mouse.move(600, 400);
	await expect(async () => {
		await page.mouse.wheel(0, 600);
		await expect(end).toBeInViewport({ timeout: 100 });
	}).toPass({ intervals: [50] });
	await page.getByRole('link', { name: '上一篇' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('雨停之后去看海');
	await open(page, '/posts/没有这一篇/');

	await expect.poll(report).toMatchObject({
		totals: { views: 3, visitors: 1, inside: 1, missing: 1 },
		sources: [
			{
				name: '知乎',
				views: 1,
				links: [{ url: 'https://www.zhihu.com/question/1', views: 1 }],
			},
			{ name: '直接打开', views: 1 },
		],
		devices: [{ name: '电脑', views: 3 }],
		missing: [{ path: '/posts/没有这一篇/', views: 1 }],
	});
	const { pages } = await report();
	const read = pages.find(({ title }) => title === '给博客写一个排版引擎');
	expect(read).toMatchObject({
		...{ page: 'post', views: 1, visitors: 1, finished: 1 },
		sources: [{ name: '知乎', views: 1 }],
		inside: 0,
	});
	expect(read?.seconds).toBeGreaterThanOrEqual(40);
	expect(read?.seconds).toBeLessThan(180);
	expect(pages.find(({ title }) => title === '雨停之后去看海')).toMatchObject({
		views: 1,
		finished: 0,
		sources: [],
		inside: 1,
	});

	await admin.goto('');
	await admin.getByRole('link', { name: '访问', exact: true }).click();
	await admin.getByRole('button', { name: '今天' }).click();
	await expect(admin).toHaveURL('visits?range=today');
	await expect(admin.locator('dl')).toContainText(/打开\s*3\s*次.*访客\s*1\s*人/);
	await expect(admin.getByRole('slider', { name: /走势/ })).toBeVisible();
	await expect(admin.getByRole('listitem').filter({ hasText: '知乎' })).toBeVisible();
	await expect(admin.getByText('另有 1 次是在站内互相点开的，不算来源。')).toBeVisible();
	await expect(admin.getByText('/posts/没有这一篇/', { exact: true })).toBeVisible();
	const pagesTable = admin.getByRole('table', { name: '文章与页面' });
	const row = pagesTable.getByRole('row', { name: /给博客写一个排版引擎/ });
	await expect(row).toContainText('100%');
	await expect(row).toContainText('知乎');
	await row.getByRole('link').click();
	await expect(admin).toHaveURL(/\/posts\/.+/);
	await expect(admin.getByRole('textbox', { name: '标题' })).toHaveValue('给博客写一个排版引擎');

	await admin.goBack();
	await admin.getByRole('button', { name: '删除一段时间的记录' }).click();
	await admin.getByRole('button', { name: '删除这 1 天' }).click();
	await expect(admin.getByText('删掉了 3 次打开')).toBeVisible();
	await expect(admin.getByText('还没有人来过')).toBeVisible();
	expect((await report()).since).toBeNull();
});
