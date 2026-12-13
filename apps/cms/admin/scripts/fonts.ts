/**
 * 准备管理界面用的字体：按 unicode-range 分片的完整字体写进 public/fonts，
 * 对应的 @font-face 与回退字体声明写进 src/generated/fonts.css。两处都是生成物，不进 Git。
 */
import { glob, mkdir, readdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { channelNotes } from '@bakablog/contract';
import { baseChars, buildFullFonts, buildSubsets, faces } from '@bakablog/design/fonts';

const root = join(import.meta.dirname, '..');
const options = { outDir: join(root, 'public/fonts'), publicPath: '/fonts/' };

// 把分散在各个区间的界面用字单独打包。这里只估计常用字，漏掉的字仍会从全量分片取。
let text =
	baseChars +
	Object.values(channelNotes)
		.map((channel) => channel.name)
		.join('');
for await (const file of glob(['index.html', 'src/**/*.{svelte,ts}'], {
	cwd: root,
	exclude: ['src/**/*.test.ts', 'src/editor-demo/**', 'src/generated/**'],
})) {
	const source = await readFile(join(root, file), 'utf8');
	const content = source.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gmu, '');
	text += content.match(/\p{Script=Han}/gu)?.join('') ?? '';
}

const fonts = await buildFullFonts({ ...options, compact: true });
const ui = await buildSubsets({
	...options,
	subsets: faces
		.filter((face) => face.widthGroup !== 'mono')
		.map(({ family, weight }) => ({ id: family + weight, family, weight, text })),
});
// 同族同字重的规则后写优先。全量片缓存与界面文案独立，改一个按钮只重切界面片。
const css = `${fonts.css}${ui.files.map((file) => file.rule).join('\n')}\n`;
await mkdir(join(root, 'src/generated'), { recursive: true });
await writeFile(join(root, 'src/generated/fonts.css'), css);

// Vite 会复制整个 public 目录，只清理本管线已不再引用的散列字体。
for (const name of await readdir(options.outDir)) {
	if (/^(serif|kai|mono)-\d{3}\.[a-f0-9]{10}\.woff2$/.test(name) && !css.includes(name)) {
		await unlink(join(options.outDir, name));
	}
}
