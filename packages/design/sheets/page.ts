/**
 * 样张：把折枝花、纹样、正文样式渲染成可以在浏览器里检查的静态页面，改视觉时靠它看效果。
 *
 * 每张样张是本目录下的一个 `<名字>.sheet.ts`，默认导出一个函数，返回一张或一组 Sheet。
 * `pnpm --filter @bakablog/design sheets` 把它们写到 dist/sheets（后面可以跟名字只生成其中几张），
 * `pnpm --filter @bakablog/design sheets:serve` 起一个本机静态服务来看，端口由环境变量 PORT 指定。
 *
 * 页面里用 `/design/…` 引用设计包里的源文件（例如 `/design/patterns/patterns.css`），
 * 所以样张要通过这个服务打开，不能直接双击文件。
 * 地址后面加 `?theme=dark` 看夜间，加 `?face=kai` 或 `?face=system` 换正文字体。
 */
import { access, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { buildFullFonts } from '../fonts/index.ts';
import { escapeXml } from '../svg.ts';

export interface Sheet {
	/** 输出的文件名，不带扩展名。 */
	name: string;
	title: string;
	/** 放进 body 的 HTML。 */
	body: string;
	/** 这张样张自己的样式。 */
	css?: string;
	/** 要引入的设计包样式，写相对设计包根目录的路径，例如 `flora/flora.css`。令牌与字体总会引入。 */
	styles?: readonly string[];
	/** 追加到 head 里的 HTML。 */
	head?: string;
	/** 放在 body 末尾的模块脚本。 */
	script?: string;
}

export type SheetModule = { default: () => Sheet | Sheet[] | Promise<Sheet | Sheet[]> };

export const designDir = join(import.meta.dirname, '..');
export const outDir = join(designDir, 'dist/sheets');

export async function katexStyles() {
	const path = 'node_modules/@bakablog/markdown/node_modules/katex/dist/katex.min.css';
	await access(join(designDir, path));
	return path;
}

const shell = `
html { background: var(--sand); color: var(--ink); }
body { margin: 0; padding: var(--s-6); font-family: var(--f-serif); font-weight: var(--w-serif); line-height: 1.6; }
.sheet-bar { display: flex; gap: var(--s-4); align-items: baseline; margin-block-end: var(--s-6); font-size: var(--fs--1); color: var(--ink-soft); }
.sheet-bar h1 { margin: 0; font-size: var(--fs-2); font-weight: var(--w-display); color: var(--ink); }
.sheet-bar a { color: var(--link); }
`;

// 主题与字体的选择写在地址里，截图工具和人都能指定。
const boot = `
const query = new URLSearchParams(location.search);
for (const key of ['theme', 'face']) {
	const value = query.get(key);
	if (value) document.documentElement.dataset[key] = value;
}
`;

function page(sheet: Sheet): string {
	const links = ['tokens.css', ...(sheet.styles ?? [])]
		.map((path) => `<link rel="stylesheet" href="/design/${escapeXml(path)}">`)
		.join('\n');
	return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeXml(sheet.title)}</title>
<script>${boot}</script>
<link rel="stylesheet" href="/fonts.css">
${links}
<style>${shell}${sheet.css ?? ''}</style>
${sheet.head ?? ''}
</head>
<body>
<header class="sheet-bar">
<h1>${escapeXml(sheet.title)}</h1>
<a href="/">全部样张</a>
<a href="?theme=light">日间</a>
<a href="?theme=dark">夜间</a>
</header>
${sheet.body}
${sheet.script ? `<script type="module">${sheet.script}</script>` : ''}
</body>
</html>
`;
}

/** 写出样张与它们共用的字体，返回写出的文件路径。 */
export async function writeSheets(sheets: readonly Sheet[]): Promise<string[]> {
	await mkdir(outDir, { recursive: true });
	const fonts = await buildFullFonts({ outDir: join(outDir, 'fonts'), publicPath: '/fonts/' });
	await writeFile(join(outDir, 'fonts.css'), `${fonts.css}\n${fonts.fallbackCss}\n`);
	const files: string[] = [];
	for (const sheet of sheets) {
		const file = join(outDir, `${sheet.name}.html`);
		await writeFile(file, page(sheet));
		files.push(file);
	}
	return files;
}

/** 写出列着全部样张的首页。 */
export async function writeIndex(sheets: readonly Pick<Sheet, 'name' | 'title'>[]): Promise<void> {
	const items = sheets
		.map(
			(sheet) => `<li><a href="/${escapeXml(sheet.name)}.html">${escapeXml(sheet.title)}</a></li>`,
		)
		.join('\n');
	await writeFile(
		join(outDir, 'index.html'),
		page({
			name: 'index',
			title: '样张',
			body: `<ul>\n${items}\n</ul>`,
			css: 'ul { padding: 0; list-style: none; font-size: var(--fs-1); } li + li { margin-block-start: var(--s-2); } li a { color: var(--link); }',
		}),
	);
}
