import { readFile } from 'node:fs/promises';
import { createRenderer } from '@bakablog/markdown/render';
import { bundle } from '../../typeset/dev/bundle.ts';
import { measureFace } from '../fonts/assets.ts';
import { ensureSources, faces } from '../fonts/index.ts';
import { defaultCache } from '../fonts/sources.ts';
import { groupTables } from '../fonts/widths.ts';
import { katexStyles } from './page.ts';

const samples = [
	[
		'雨后手记',
		'life',
		'河堤上的树刚刚换过叶子。早班车到了桥头，车上的人都在打瞌睡，只有一个小姑娘趴在窗上，看一把落在水里的黄伞。车开出两站，她忽然说：“它也到站了。”',
	],
	[
		'技术笔记',
		'tech',
		'把照片从相机导进电脑以后，我用<a href="#code">一个小工具</a>按日期分组。文件名里的 UTC 时间要先换成本地时间，否则在台北拍的第一张照片，到了电脑里就会跑回<em>昨天的目录</em>。',
	],
	[
		'引号与夹注',
		'quotes',
		'“你记得那本《潮汐表》吗？”“记得。扉页上还写着‘给小满’，旁边画了一只猫。”她把书递给我（是那本蓝的），我才认出封底的署名：阿禾·林。',
	],
	[
		'长网址',
		'url',
		'我把最早的一张底片放到了这里：<a href="https://example.com/notes/river-bank/winter_2026?roll=7&amp;frame=12#bridge">https://example.com/notes/river-bank/winter_2026?roll=7&amp;frame=12#bridge</a>。点开后可以看见桥洞里的船。',
	],
	[
		'行内代码',
		'code',
		'目录名不用手动输入。敲下 <kbd>Tab</kbd> 补全路径，再运行 <code>pnpm --filter @bakablog/typeset test</code>，等终端显示 <samp>passed</samp> 就好。',
	],
	[
		'公式与脚注',
		'math',
		'桥面离水面还有多高？用桥面标高减去水位，写成 <span class="md-math-inline">Δh = H − h</span> 就很清楚了。两次读数要从同一个零点起算<sup><a data-footnote-ref href="#math">1</a></sup>，不能直接拿表盘上的数字相减。',
	],
	[
		'浮动首字',
		'float',
		'<span class="md-dropcap">风</span>停在旧码头。洗过的帆布搭在栏杆上，几个孩子蹲在地上，用树枝给蜗牛画了一条赛道。跑在最前面的那一只翻过了白线，径直往卖冰棍的小车爬去。',
	],
	['标题均衡', 'title', '给博客写一个排版引擎：从断行到标点挤压'],
	['图注均衡', 'caption', '图三　从东岸望向旧桥，最后一班船刚刚离开渡口。'],
	[
		'原有换行',
		'source',
		'窗台上有两只碗，一只用来盛水。<br>另一只呢？傍晚的时候，它总能盛住一点天光。',
	],
	[
		'窄版心',
		'narrow',
		'“快看！”她指着窗外，三只白鹭从水面上掠过——一只、两只，第三只在桥边落了脚。',
	],
	[
		'宽版心',
		'wide',
		'相册翻到第32页，夹着一张褪了色的车票。背面有两行铅笔字：“渡口往北，沿着石阶走到尽头。”后来我照着走了一遍，石阶还在，尽头多了一家修表铺，橱窗里每块表指的时间都不一样。',
	],
	['断点后的强调', 'emphasis', '书的最后一页只写着再<em>见</em>。'],
	['断点后的链接', 'link', '旧照片里还有那条小船<a href="#caption">，见图 3</a>。'],
	['数字旁的断点', 'boundary', '上车以后记得坐到第3站。'],
	['强调结尾', 'end-em', '书的最后一页只写着再<em>见</em>'],
	['链接结尾', 'end-link', '旧照片里还有那条小船<a href="#caption">，见图 3</a>'],
	['代码结尾', 'end-code', '书的最后一页只写着再<code>见</code>'],
	[
		'首字旁的满行',
		'dropcap',
		'<span class="md-dropcap">台</span>风过境的第三天，雨终于停了。我坐早上 6:10 的头班车去海边，车上除了司机只有我一个人。司机把收音机拧得很小，播的是天气预报，说今天“多云转晴，海上仍有大浪”，然后是一段很老的歌。',
	],
] as const;

const css = `
body { max-width: 112rem; margin: auto; padding: clamp(1rem,3vw,3rem) }
.sheet-bar, nav { flex-wrap: wrap; }
nav { display:flex; gap: 1.25rem; align-items: baseline; margin-bottom:1.5rem; }
nav a, main a { color:var(--link); text-underline-offset:0.18em }
#status { margin-inline-start:auto; color:var(--ok) }
main { background:var(--chalk); box-shadow:var(--shadow-sheet); padding-inline:clamp(1rem,3vw,3rem) }
section { padding-block:1.6rem 2.2rem; border-block-end:1px solid var(--line) }
h2 { display:flex; align-items:baseline; gap:1em; font:inherit; margin:0 0 1rem; color:var(--ink-soft) }
h2 b { color:var(--cinnabar); font:0.8rem var(--f-mono) }
output { margin-inline-start:auto; font-size:0.875rem; color:var(--ok) }
[data-fail] { color:var(--danger) !important }
.spread { display:grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap:clamp(1.5rem,4vw,4rem) }
figure { margin:0; min-width:0 }
figcaption { font:0.875rem var(--f-kai); color:var(--ink-soft); margin-block-end:0.6rem }
.copy { font:var(--w-body) 18px/1.9 var(--f-body); max-width:32em; margin:0; outline:1px dashed var(--line); overflow-wrap:anywhere }
#life .copy { text-indent:2em; font-family:var(--f-kai) }
#title .copy { max-width:12em; font-size:clamp(1.5rem,2.6vw,2.25rem); line-height:1.6 }
#caption .copy { max-width:18em; font-size:16px; color:var(--ink-soft) }
#narrow .copy { max-width:10em }
#wide .copy { max-width:46em }
#emphasis .copy, #link .copy { max-width:10.25em }
/* 让首行余量在一个字宽的两侧变化，覆盖下一个字刚好能放下和放不下的情况。 */
#end-em .copy, #end-link .copy, #end-code .copy { max-width:min(10.25em, 9.75em + 0.5vw) }
#boundary .copy { max-width:10em }
code,kbd,samp { font:0.88em var(--f-mono); background:var(--chalk-lo); padding:0.08em 0.25em }
sup { line-height:0 }
#math .md-math-inline { display:inline-block; padding-inline:0.3em; color:var(--ultramarine) }
#katex .copy { max-width:27em }
#katex .katex { font-size:1.1em }
.md-dropcap { float:left; text-align:center; width:54px; line-height:54px; font-size:38px; margin:8px 18px 0 0; background:var(--leaf) }
#dropcap .copy { max-width:36em }
#dropcap .md-dropcap { width:52.2px; line-height:52.2px; margin:8.1px 19.8px 0 0 }
@media(max-width:52rem) { .spread { grid-template-columns:minmax(0,1fr) } h2 { flex-wrap:wrap } }
`;

export default async function typesetSheet() {
	await ensureSources();
	const tables = groupTables(
		await Promise.all(faces.map((face) => measureFace(face, defaultCache))),
	);
	const fonts = { 'Baka Serif': tables.serif, 'Baka Kai': tables.kai, 'Baka Mono': tables.mono };
	const styles = await readFile(
		new URL(import.meta.resolve('@bakablog/typeset/typeset.css')),
		'utf8',
	);
	// 与示例文章相同的公式和版心。原生排版时公式跨行，接管后应按一个原子计宽、计行。
	const { html } = await createRenderer().render(
		'先试一个笨办法，给每行剩下的空白记一笔账：$\\sum_i (w-w_i)^2$。末行不算。平方的作用是让一行特别松比两行都有点松更难看，算法就会倾向于把空白摊开。',
	);
	const formula = html.match(/^<p>(.+)<\/p>$/su)?.[1];
	if (!formula) throw new Error('行内公式样文应只有一个段落');
	const body = [...samples, ['行内求和公式', 'katex', formula] as const]
		.map(([title, id, html], index) => {
			const balance = id === 'title' || id === 'caption' ? ' data-typeset="balance"' : '';
			const columns = ['原生', '引擎']
				.map(
					(label, engine) =>
						`<figure><figcaption>${label}</figcaption><p class="copy${engine ? ' engine' : ''}"${balance}>${html}</p></figure>`,
				)
				.join('');
			return `<section id="${id}"><h2><b>${String(index + 1).padStart(2, '0')}</b>${title}<output></output></h2><div class="spread">${columns}</div></section>`;
		})
		.join('\n');
	return {
		name: 'typeset',
		styles: [await katexStyles()],
		title: '中文排版校样',
		body: `<nav><a href="?face=serif">新致宋</a><a href="?face=kai">文楷</a><span id="status">正在核对字体与行宽…</span></nav><main>${body}</main>`,
		css: css + styles,
		script: `const sampleFonts = ${JSON.stringify(fonts)};\n${await bundle('dev/sheet.ts')}`,
	};
}
