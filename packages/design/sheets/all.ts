/** 生成样张：不带参数时生成全部，带名字时只生成对应的 `<名字>.sheet.ts`。 */
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { type Sheet, type SheetModule, writeIndex, writeSheets } from './page.ts';

const suffix = '.sheet.ts';
const wanted = new Set(process.argv.slice(2));
const names = (await readdir(import.meta.dirname))
	.filter((file) => file.endsWith(suffix))
	.map((file) => file.slice(0, -suffix.length))
	.sort();
const unknown = [...wanted].filter((name) => !names.includes(name));
if (unknown.length > 0) {
	console.error(`没有这些样张：${unknown.join('、')}。现有：${names.join('、') || '（空）'}`);
	process.exit(1);
}

const all: Sheet[] = [];
const built: Sheet[] = [];
for (const name of names) {
	const module = (await import(
		pathToFileURL(join(import.meta.dirname, `${name}${suffix}`)).href
	)) as SheetModule;
	const sheets = [await module.default()].flat();
	all.push(...sheets);
	if (wanted.size === 0 || wanted.has(name)) built.push(...sheets);
}
const files = await writeSheets(built);
await writeIndex(all);
for (const file of files) console.log(file);
