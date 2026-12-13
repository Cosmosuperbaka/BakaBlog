import { defineConfig } from 'astro/config';

export default defineConfig({
	site: process.env.SITE_URL || 'https://example.com',
	publicDir: './.cache/public',
	trailingSlash: 'always',
	output: 'static',
	vite: {
		build: {
			// 小号的公式字体也走独立文件；脚本再小也不内联（页面只允许结构化数据与定昼夜那一段内联脚本）。
			// 其余资源沿用默认阈值。
			assetsInlineLimit: (path) =>
				/KaTeX_.*\.(?:woff2?|ttf)$|\.js$/iu.test(path) ? false : undefined,
		},
	},
});
