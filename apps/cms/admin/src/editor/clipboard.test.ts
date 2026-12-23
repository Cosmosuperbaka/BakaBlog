// @vitest-environment happy-dom

import { describe, expect, it } from 'vitest';
import { fromCodeEditor, lostImages, pastedImages, pastedTable, tidy } from './clipboard.ts';

const image = (name = 'image.png') => new File(['x'], name, { type: 'image/png' });
const clipboard = (types: Record<string, string>, ...files: File[]) =>
	({ files, getData: (type: string) => types[type] ?? '' }) as unknown as DataTransfer;
const html = (source: string, ...files: File[]) => clipboard({ 'text/html': source }, ...files);
const tidied = (source: string) => {
	const root = document.createElement('div');
	root.innerHTML = source;
	return tidy(root).innerHTML;
};
/** 表格软件复制出来的样子：样式表、列宽、合并的格子，还有藏起来的行。 */
const sheet = `<html><head><style>td{color:black}</style></head><body><!--StartFragment-->
<table border=0><colgroup><col width=72></colgroup>
 <tr height=18><td colspan=2>第三季度</td><td>数目</td></tr>
 <tr><td rowspan=2>含税</td><td>七月</td><td align=right>1,200</td></tr>
 <tr><td>八月</td><td align=right>980</td></tr>
 <tr style='display:none'><td>藏</td><td>起来</td><td>的</td></tr>
 <tr height=0 style='display:none'><td width=72></td><td width=72></td><td width=72></td></tr>
</table><!--EndFragment--></body></html>`;

describe('该用剪贴板里的哪一样', () => {
	it('截图、从网页复制的图片照常上传', () => {
		const shot = image();
		expect(pastedImages(clipboard({}, shot))).toEqual([shot]);
		expect(pastedImages(html('<img src="https://example.com/a.png" alt="窗">', shot))).toEqual([
			shot,
		]);
		expect(pastedImages(html('<style>p{}</style><img src="file:///C:/a.png">', shot))).toEqual([
			shot,
		]);
	});

	it('从文件夹里复制的图片照常上传，文字只是它的文件名', () => {
		const files = [image('窗.png'), image('雨.png')];
		expect(pastedImages(clipboard({ 'text/plain': '窗.png\n/home/雨.png\n' }, ...files))).toEqual(
			files,
		);
	});

	it('复制的是文字，附带的快照不上传', () => {
		expect(pastedImages(html(sheet, image()))).toEqual([]);
		expect(pastedImages(clipboard({ 'text/plain': '一段话' }, image()))).toEqual([]);
		expect(pastedImages(null)).toEqual([]);
	});

	it('数出带不过来的图片', () => {
		expect(
			lostImages(
				html(
					'<p>字<img src="file:///C:/a.png"><img src="data:image/png;base64,AA"><img src="https://example.com/a.png"></p>',
				),
			),
		).toBe(2);
		expect(lostImages(html('<p>&lt;img&gt;</p>'))).toBe(0);
	});

	it('从 VS Code 复制的内容用纯文字，语言换成这里的叫法', () => {
		const meta = (mode: string) =>
			JSON.stringify({ version: 1, isFromEmptySelection: false, multicursorText: null, mode });
		const copied = (mode: string) =>
			fromCodeEditor(
				clipboard({
					'vscode-editor-data': meta(mode),
					'text/plain': 'if (a) {\r\n\tb();\r\n}\r\n',
				}),
			);
		expect(copied('typescriptreact')).toEqual({ lang: 'tsx', text: 'if (a) {\n\tb();\n}' });
		expect(copied('rust')?.lang).toBe('rust');
		expect(copied('shellscript')?.lang).toBe('bash');
		expect(copied('plaintext')?.lang).toBe('');
		expect(copied('zig')?.lang).toBe('zig');
		expect(fromCodeEditor(clipboard({ 'text/plain': '字' }))).toBeNull();
	});
});

describe('表格', () => {
	const table = (source: string) => pastedTable(html(`<table>${source}</table>`));

	it('从表格软件复制的变成 Markdown 表格：合并的格子留空，藏起来的行不要，数字列靠右', () => {
		expect(pastedTable(html(sheet))).toBe(
			[
				'| 第三季度 |  | 数目 |',
				'| --- | --- | --: |',
				'| 含税 | 七月 | 1,200 |',
				'|  | 八月 | 980 |',
			].join('\n'),
		);
	});

	it('格子里的强调、代码、链接与换行都留着，竖线要转义', () => {
		expect(
			table(`<tr><th>写法</th><th style="text-align:center">说明</th></tr>
				<tr><td><code>a|b</code></td><td style="text-align:center">甲|乙 <b> 重点 </b>，<a href="https://example.com/x">这里*</a></td></tr>
				<tr><td><p>第一段</p>
					<p>第二段</p></td><td style="text-align:center">折行<br>再写<br></td></tr>`),
		).toBe(
			[
				'| 写法 | 说明 |',
				'| --- | :-: |',
				'| `a\\|b` | 甲\\|乙  **重点** ，[这里\\*](https://example.com/x) |',
				'| 第一段<br>第二段 | 折行<br>再写 |',
			].join('\n'),
		);
	});

	it('整列都空的略去；只有一列的、格子里套着列表的不是表格', () => {
		expect(table('<tr><td></td><td>甲</td><td></td><td>乙</td></tr>')).toBe(
			'| 甲 | 乙 |\n| --- | --- |',
		);
		expect(table('<tr><td></td><td>第一行</td></tr><tr><td></td><td>第二行</td></tr>')).toBeNull();
		expect(table('<tr><td>甲</td><td><ul><li>乙</li></ul></td></tr>')).toBeNull();
	});

	it('表格外面还有别的字就不算只有一张表格', () => {
		expect(pastedTable(html(`<p>说明</p>${sheet}`))).toBeNull();
		expect(pastedTable(html('<p>没有表格</p>'))).toBeNull();
	});
});

describe('收拾别处来的 HTML', () => {
	it('Google 文档包在外面的 b 不算加粗，写在样式里的加粗、斜体、删除线认得', () => {
		expect(
			tidied(
				'<b style="font-weight:normal"><p><span style="font-weight:400">平常</span><span style="font-weight:700;font-style:italic">重点</span><span style="text-decoration:line-through">划掉</span></p></b>',
			).replace(/ style="[^"]*"/g, ''),
		).toBe(
			'<p><span>平常</span><span><em><strong>重点</strong></em></span><span><s>划掉</s></span></p>',
		);
	});

	it('标题里的字号粗细不当成加粗', () => {
		expect(tidied('<h2><span style="font-weight:700">标题</span></h2>')).not.toContain('strong');
	});

	it('打不开的图片与链接去掉，字留着；能用的不动', () => {
		expect(
			tidied(
				'<p><img src="file:///C:/a.png"><a href="#_Toc1">目录</a><a href="javascript:0">脚本</a></p>',
			),
		).toBe('<p>目录脚本</p>');
		const good =
			'<p><a href="https://example.com/">链接</a><img src="https://example.com/a.png"></p>';
		expect(tidied(good)).toBe(good);
	});

	it('源码里的折行不在中文字之间留下空格，代码里的换行不动', () => {
		expect(tidied('<p>第一行，\n    第二行 and\n    more</p><pre>甲\n乙</pre>')).toBe(
			'<p>第一行，第二行 and\n    more</p><pre>甲\n乙</pre>',
		);
	});

	it('空段落去掉，代码块带上语言', () => {
		expect(
			tidied('<p>&nbsp;</p><pre><code class="hljs language-ts">let a;</code></pre><p><br></p>'),
		).toBe('<pre data-lang="ts"><code class="hljs language-ts">let a;</code></pre>');
	});

	it('从前台或预览复制的代码块带着语言与文件名，块头的字不要', () => {
		expect(
			tidied(
				'<figure class="md-code" data-lang="ts" data-title="a.ts"><figcaption>TypeScript a.ts<button>复制</button></figcaption><pre class="shiki"><code>let a;</code></pre></figure>',
			),
		).toBe('<pre class="shiki" data-lang="ts" data-title="a.ts"><code>let a;</code></pre>');
	});

	it('夹在文字里的表格也变成 Markdown，标题另成一段；排版用的表格每格一段', () => {
		expect(
			tidied(
				'<p>前</p><table><caption>表一</caption><tr><td>甲</td><td>乙</td></tr></table><table><tr><td>一</td></tr><tr><td><table><tr><td>丙</td><td>丁</td></tr></table></td></tr></table>',
			).replace(/<\/?(?:table|tbody|tr)>/g, ''),
		).toBe(
			'<p>前</p><div>表一</div><pre class="md-raw">| 甲 | 乙 |\n| --- | --- |</pre><div>一</div><div><pre class="md-raw">| 丙 | 丁 |\n| --- | --- |</pre></div>',
		);
	});
});
