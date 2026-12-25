import { test as base, expect, type Page } from '@playwright/test';
import { buildSite, type Environment } from './environment.ts';

export const environment: Environment = JSON.parse(process.env.E2E_ENVIRONMENT ?? '{}');

export { expect };
/** 用这枚令牌取内容，重新构建前台；不给就用现成的一枚。 */
export const rebuild = (token = environment.token) => buildSite({ ...environment, token });
export const test = base.extend<{ admin: Page }>({
	/** 读者打开的是前台。 */
	baseURL: environment.site,
	/** 登录好的后台。 */
	admin: async ({ browser }, use) => {
		const page = await browser.newPage({ baseURL: `${environment.cms}/` });
		await page.goto('');
		await page.getByLabel('管理密码').fill(environment.password);
		await page.getByRole('button', { name: '进入' }).click();
		await expect(page.getByRole('link', { name: '新建文章' })).toBeVisible();
		await use(page);
		await page.close();
	},
});
