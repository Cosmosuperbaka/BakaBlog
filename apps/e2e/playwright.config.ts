import { defineConfig } from '@playwright/test';

export default defineConfig({
	testDir: '.',
	globalSetup: './environment.ts',
	// 环境只搭一套，前台的产物目录也只有一份，测试排着队跑。
	workers: 1,
	// 一条测试里可能重新构建两次前台，机器忙时一次就要一分钟；页面卡没卡住由每一步自己的时限管。
	timeout: 5 * 60_000,
	expect: { timeout: 15_000 },
	forbidOnly: !!process.env.CI,
	use: {
		actionTimeout: 15_000,
		navigationTimeout: 30_000,
		// 用机器上装好的 Chrome，不另外下载浏览器。
		channel: 'chrome',
		locale: 'zh-CN',
		timezoneId: 'Asia/Shanghai',
		trace: 'retain-on-failure',
	},
});
