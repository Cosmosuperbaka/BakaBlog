import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { getData, urls } from '../src/data/index.ts';
import { builtFile, cache, dist, output } from './files.ts';
import {
	emitFonts,
	pageTexts,
	searchPlan,
	sharedText,
	subsetPlan,
	withPreload,
	writeStyle,
} from './font-plan.ts';

const data = getData();
if (process.argv.includes('--dev')) {
	// 开发时还没有页面可读，用内容里的全部用字加上页面与脚本源码里的界面文字。
	const folder = join(import.meta.dirname, '../src');
	const sources = readdirSync(folder, { recursive: true, encoding: 'utf8' })
		.filter((name) => /\.(?:astro|ts)$/u.test(name))
		.map((name) => readFileSync(join(folder, name), 'utf8'));
	const content = readFileSync(join(cache, 'content.json'), 'utf8');
	const text = [...new Set(content + sources.join(''))].join('').replace(/\p{Cc}/gu, '');
	const fonts = await emitFonts(
		output,
		subsetPlan({ serif: text, bold: text, black: text, mono: text }),
	);
	for (const { url } of data.routes) writeStyle(output, url, fonts.css);
} else {
	const pages = pageTexts(data);
	const shared = sharedText(data, pages);
	for (const [url, usage] of pages) {
		const plan =
			url === urls.search ? searchPlan(usage, pages.values()) : subsetPlan(usage, shared);
		const fonts = await emitFonts(dist, plan);
		writeStyle(dist, url, fonts.css);
		const file = builtFile(url);
		writeFileSync(file, withPreload(readFileSync(file, 'utf8'), fonts.files));
	}
}
