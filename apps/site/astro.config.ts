import { readFileSync } from 'node:fs';
import { unified } from '@astrojs/markdown-remark';
import sitemap from '@astrojs/sitemap';
import type { ExportSnapshot } from '@bakablog/contract';
import { defineConfig } from 'astro/config';
import rehypeKatex from 'rehype-katex';
import remarkMath from 'remark-math';
import { rehypeFigures } from './src/lib/rehype-figures.ts';

// 同步脚本先于 Astro 运行，这里读到的总是本次构建要用的快照。
const snapshot: ExportSnapshot = JSON.parse(
	readFileSync(new URL('./.cache/snapshot.json', import.meta.url), 'utf8'),
);

export default defineConfig({
	// 规范链接、站点地图与分享卡片都要绝对地址；部署时用环境变量给出真实域名。
	site: process.env.SITE_URL ?? 'https://example.com',
	trailingSlash: 'always',
	integrations: [sitemap()],
	prefetch: { prefetchAll: true, defaultStrategy: 'hover' },
	markdown: {
		processor: unified({
			remarkPlugins: [remarkMath],
			rehypePlugins: [rehypeKatex, [rehypeFigures, { media: snapshot.media }]],
			remarkRehype: { footnoteLabel: '脚注', footnoteBackLabel: '回到正文' },
			// 标点按作者写的原样输出，不做西文式的引号与破折号替换。
			smartypants: false,
		}),
		shikiConfig: {
			themes: { light: 'vitesse-light', dark: 'vitesse-dark' },
			defaultColor: false,
		},
	},
});
