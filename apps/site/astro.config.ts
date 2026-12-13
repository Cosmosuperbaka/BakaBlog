import { defineConfig } from 'astro/config';

export default defineConfig({
	site: process.env.SITE_URL || 'https://example.com',
	publicDir: './.cache/public',
	trailingSlash: 'always',
	output: 'static',
	vite: {
		build: {
			// 小号的公式字体也走独立文件，其余资源沿用默认阈值。
			assetsInlineLimit: (path) => (/KaTeX_.*\.(?:woff2?|ttf)$/iu.test(path) ? false : undefined),
		},
	},
});
