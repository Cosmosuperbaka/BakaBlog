import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { Page } from '@playwright/test';
import { expect, rebuild, test } from './stage.ts';

/** 在后台建一枚令牌，抄下只显示一次的那串值。 */
async function newToken(admin: Page, name: string, scopes: string[]) {
	await admin.goto('/settings/tokens');
	await admin.getByRole('button', { name: '新建令牌' }).first().click();
	await admin.getByLabel('名称').fill(name);
	for (const scope of scopes) await admin.getByRole('checkbox', { name: scope }).check();
	await admin.getByRole('button', { name: '创建令牌' }).click();
	return admin.getByLabel('新令牌的值').inputValue();
}

test('写一篇发出去，读者来留言，放行后大家都看得到', async ({ admin, page }) => {
	const title = '冬天的第一杯热可可';
	await admin.getByRole('link', { name: '新建文章' }).click();
	await admin.getByRole('textbox', { name: '标题' }).fill(title);
	await admin.getByRole('textbox', { name: '正文' }).click();
	await admin.keyboard.type('牛奶要小火慢慢热。\n## 做法\n可可粉先用一点**温水**化开。');
	await expect(admin.getByRole('status').first()).toHaveText(/已保存/);
	await admin.reload();
	await expect(admin.getByRole('textbox', { name: '标题' })).toHaveValue(title);
	await expect(admin.getByRole('textbox', { name: '正文' })).toContainText(
		'可可粉先用一点温水化开。',
	);
	await admin.getByRole('button', { name: '发布', exact: true }).click();
	await expect(admin.getByText('已发布，部署后读者就能看到')).toBeVisible();

	await rebuild(await newToken(admin, '托管平台', ['构建前台']));
	await page.goto('/');
	await page.getByRole('link', { name: title, exact: true }).click();
	await expect(page.getByRole('heading', { level: 2, name: '做法' })).toBeVisible();
	await expect(page.locator('.prose strong')).toHaveText('温水');

	const words = '照着做了，真的不会结块。';
	await page.getByLabel('昵称').fill('路过的人');
	await page.getByLabel('想说的话').fill(words);
	await page.getByRole('button', { name: '提交' }).click();
	await expect(page.getByText('收到了。我看过之后，它就会出现在这里。')).toBeVisible();

	await admin.goto('/comments');
	const comment = admin.getByRole('listitem', { name: '路过的人的留言' });
	await expect(comment).toContainText(words);
	await comment.getByRole('button', { name: '通过' }).click();
	await expect(comment).toHaveCount(0);

	await rebuild();
	await page.reload();
	await expect(page.getByRole('region', { name: '评论' })).toContainText(words);
});

test('读者申请友链，通过后出现在友链页', async ({ admin, page }) => {
	await page.goto('/friends/');
	await page.getByLabel('博客名称').fill('海边小屋');
	await page.getByRole('textbox', { name: '地址', exact: true }).fill('https://example.com/shore');
	await page.getByLabel('简介').fill('写潮水，也写晾在绳上的衣服。');
	await page.getByRole('button', { name: '提交申请' }).click();
	await expect(page.getByText('申请收到了，我看过后就加上。')).toBeVisible();

	await admin.goto('/friends');
	const application = admin.getByRole('article').filter({ hasText: '海边小屋' });
	await application.getByRole('button', { name: '通过' }).click();
	await expect(application).toHaveCount(0);

	await rebuild();
	await page.reload();
	await expect(page.getByRole('main').getByRole('link', { name: '海边小屋' })).toBeVisible();
});

test('照后台给的配置接上 Agent，它写的草稿等站主来发', async ({ admin }) => {
	const token = await newToken(admin, '写作 Agent', ['读取内容', '写草稿']);
	const config = await admin.locator('pre', { hasText: 'mcpServers' }).textContent();
	const { url, headers } = JSON.parse((config ?? '').replace('<令牌>', token)).mcpServers.bakablog;
	const agent = new Client({ name: '流程测试', version: '1' });
	await agent.connect(
		new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers } }),
	);
	const { tools } = await agent.listTools();
	expect(tools.map(({ name }) => name)).toContain('create_post');
	expect(tools.map(({ name }) => name)).not.toContain('publish_post');
	const { isError } = await agent.callTool({
		name: 'create_post',
		arguments: { title: '窗外的梧桐', category: '随笔', body: '叶子落了大半。' },
	});
	expect(isError).toBeFalsy();
	await agent.close();

	await admin.goto('/');
	const row = admin.getByRole('row', { name: '窗外的梧桐' });
	await expect(row).toContainText('草稿');
	await expect(row).toContainText('Agent');
});
