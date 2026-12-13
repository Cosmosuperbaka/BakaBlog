import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getData } from '../src/data/index.ts';
import { cache, dist, output } from './files.ts';
import { emitFonts, pageTexts, sharedText, writeStyles } from './font-plan.ts';

const data = getData();
if (process.argv.includes('--dev')) {
	const text = [...new Set(readFileSync(join(cache, 'content.json'), 'utf8'))].join('');
	const fonts = await emitFonts(output, { serif: text, kai: text, mono: text });
	for (const { url } of data.routes) writeStyles(output, url, fonts);
} else {
	const pages = pageTexts(data);
	const shared = sharedText(data, pages);
	for (const [url, usage] of pages) writeStyles(dist, url, await emitFonts(dist, usage, shared));
}
