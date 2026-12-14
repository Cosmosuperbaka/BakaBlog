import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { getData, urls } from '../src/data/index.ts';
import { builtFile, cache, dist, output } from './files.ts';
import {
	emitFonts,
	pageTexts,
	searchPlan,
	sharedText,
	subsetPlan,
	writeStyles,
} from './font-plan.ts';
import { withFontPreload } from './preload.ts';

const data = getData();
if (process.argv.includes('--dev')) {
	const text = [...new Set(readFileSync(join(cache, 'content.json'), 'utf8'))].join('');
	const fonts = await emitFonts(
		output,
		subsetPlan({ serif: text, kai: text, mono: text, display: text }),
	);
	for (const { url } of data.routes) writeStyles(output, url, fonts);
} else {
	const pages = pageTexts(data);
	const shared = sharedText(data, pages);
	for (const [url, usage] of pages) {
		const plan =
			url === urls.search ? searchPlan(usage, pages.values()) : subsetPlan(usage, shared);
		const fonts = await emitFonts(dist, plan);
		writeStyles(dist, url, fonts);
		const file = builtFile(url);
		writeFileSync(file, withFontPreload(readFileSync(file, 'utf8'), fonts.files, usage.hasBody));
	}
}
