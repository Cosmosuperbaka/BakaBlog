import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { getData } from '../src/data/index.ts';
import { urls } from '../src/data/urls.ts';
import { builtFile, cache, dist, output } from './files.ts';
import { emitFonts, pageTexts, sharedText, writeStyles } from './font-plan.ts';
import { withFontPreload } from './preload.ts';

const data = getData();
if (process.argv.includes('--dev')) {
	const text = [...new Set(readFileSync(join(cache, 'content.json'), 'utf8'))].join('');
	const fonts = await emitFonts(output, { serif: text, kai: text, mono: text });
	for (const { url } of data.routes) writeStyles(output, url, fonts);
} else {
	const pages = pageTexts(data);
	const shared = sharedText(data, pages);
	for (const [url, usage] of pages) {
		const fonts = await emitFonts(dist, usage, shared);
		writeStyles(dist, url, fonts);
		const main = fonts.files.find((file) => file.id === 'shared');
		if (!main) continue;
		const file = builtFile(url);
		writeFileSync(file, withFontPreload(readFileSync(file, 'utf8'), urls.fontStyle(url), main.url));
	}
}
