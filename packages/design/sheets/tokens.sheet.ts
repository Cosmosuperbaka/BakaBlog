/** 令牌样张：颜料、字体与字号阶梯。改 tokens.css 之后看这一张。 */
import type { Sheet } from './page.ts';

const pigments: readonly (readonly [string, string, string])[] = [
	['--leaf', '箔', '屏风的地、题头、金笺'],
	['--leaf-hi', '箔的亮面', ''],
	['--leaf-deep', '箔的暗面', ''],
	['--sand', '砂地', '页面底'],
	['--chalk', '胡粉', '正文纸面'],
	['--chalk-hi', '抬起的纸', ''],
	['--chalk-lo', '压下去的纸', ''],
	['--ink', '墨', '文字'],
	['--ink-soft', '淡墨', '辅助文字'],
	['--ink-faint', '更淡的墨', '占位与禁用'],
	['--ultramarine', '群青', '流水、链接、技术向'],
	['--malachite', '石绿', '叶、标签、生活向'],
	['--cinnabar', '朱砂', '印章、花蕊、危险操作'],
	['--gamboge', '藤黄', '提醒'],
	['--indigo-paper', '绀纸', '技术向题头、代码块'],
	['--gilt', '泥金', '绀纸上的字与线'],
];

const sample =
	'写下来，就可以放心忘掉了。台风过境的第三天，雨终于停了：6:10 的头班车上只有我一个人。';
const faces: readonly (readonly [string, string, string])[] = [
	['宋体（正文）', 'var(--f-serif)', 'var(--w-serif)'],
	['宋体（标题）', 'var(--f-serif)', 'var(--w-display)'],
	['楷体', 'var(--f-kai)', 'var(--w-kai)'],
	['等宽', 'var(--f-mono)', '400'],
];
const steps = [
	'--fs--2',
	'--fs--1',
	'--fs-0',
	'--fs-1',
	'--fs-2',
	'--fs-3',
	'--fs-4',
	'--fs-5',
	'--fs-6',
];

export default function tokens(): Sheet {
	const swatches = pigments
		.map(
			([name, label, role]) =>
				`<li><span class="chip" style="background: var(${name})"></span><b>${label}</b><code>${name}</code><small>${role}</small></li>`,
		)
		.join('\n');
	const type = faces
		.map(
			([label, family, weight]) =>
				`<p class="face" style="font-family: ${family}; font-weight: ${weight}"><small>${label}</small>${sample}<br>The quick brown fox, 0123456789 — const lines = compose(paragraph);</p>`,
		)
		.join('\n');
	const scale = steps
		.map(
			(step) =>
				`<p style="font-size: var(${step}); font-weight: var(--w-display)"><small>${step}</small>忘却之庭</p>`,
		)
		.join('\n');
	return {
		name: 'tokens',
		title: '令牌：颜料、字体与字号',
		body: `<h2>颜料</h2><ul class="swatches">${swatches}</ul>
<h2>纸上的字</h2><div class="paper">${type}</div>
<h2>绀纸上的字</h2><div class="paper indigo">${type}</div>
<h2>字号阶梯</h2><div class="paper scale">${scale}</div>`,
		css: `
h2 { font-size: var(--fs-1); font-weight: var(--w-serif); color: var(--ink-soft); margin-block: var(--s-7) var(--s-4); }
.swatches { display: grid; grid-template-columns: repeat(auto-fill, minmax(13rem, 1fr)); gap: var(--s-4); padding: 0; list-style: none; }
.swatches li { display: grid; grid-template-columns: 3.5rem 1fr; column-gap: var(--s-3); align-items: center; font-size: var(--fs--1); }
.swatches b { font-weight: inherit; font-size: var(--fs-0); }
.swatches code, .swatches small { grid-column: 2; color: var(--ink-soft); font-family: var(--f-mono); font-size: var(--fs--2); }
.swatches small { font-family: inherit; }
.chip { grid-row: span 3; inline-size: 3.5rem; block-size: 3.5rem; border: 1px solid var(--line); border-radius: var(--r-sheet); }
.paper { max-inline-size: 44rem; padding: var(--s-6); background: var(--chalk); box-shadow: var(--shadow-sheet); }
.paper.indigo { background: var(--indigo-paper); color: var(--gilt); }
.paper p { margin: 0 0 var(--s-5); font-size: var(--fs-body); line-height: var(--lh-body); }
.paper small { display: block; font-family: var(--f-serif); font-size: var(--fs--2); color: var(--ink-faint); }
.paper.indigo small { color: var(--gilt-soft); }
.scale p { line-height: 1.3; margin-block-end: var(--s-3); }
`,
	};
}
