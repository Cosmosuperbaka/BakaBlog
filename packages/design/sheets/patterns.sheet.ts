/**
 * 纹样样张：拼在一起的首屏示意（桌面与手机各截一次）、入场与主题切换的演示，
 * 以及每样纹样按真实使用尺寸的展示。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
	leafArt,
	leafLay,
	moon,
	readPalette,
	type Scheme,
	sealArt,
	stream,
} from '../patterns/index.ts';
import { designDir, type Sheet } from './page.ts';

const styles = ['patterns/patterns.css'];

/** 重播入场、切换日夜：只给样张用，页面自己的脚本另写。 */
const script = `
const hero = document.querySelector('[data-hero]');
const lay = ${JSON.stringify(leafLay)};
document.querySelector('[data-replay]')?.addEventListener('click', () => {
	hero.classList.remove('pt-enter');
	hero.querySelector('.pt-leaf-lay')?.remove();
	void hero.offsetWidth;
	hero.insertAdjacentHTML('afterbegin', lay);
	hero.classList.add('pt-enter');
});
for (const button of document.querySelectorAll('[data-theme-toggle]')) {
	button.addEventListener('click', () => {
		const root = document.documentElement;
		const dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
		root.dataset.theme = dark ? 'light' : 'dark';
	});
}
`;

function hero(): Sheet {
	const fall = stream({ kind: 'fall' });
	const span = stream({ kind: 'span' });
	return {
		name: 'patterns-hero',
		title: '纹样：首屏示意',
		styles,
		script,
		body: `
<main class="hero pt-leaf pt-enter" data-hero>
${leafLay}
<span class="pt-dust" aria-hidden="true"></span>
<span class="pt-dust pt-dust--br" aria-hidden="true"></span>
<span class="pt-moon hero-moon" aria-hidden="true"></span>
<div class="hero-stream" aria-hidden="true">${fall.svg}</div>
<div class="hero-flower">花的位置</div>
<nav class="hero-bar">
<a class="hero-mark" href="#"><span class="pt-seal">庭</span><span>忘却之庭</span></a>
<span class="hero-links"><a href="#">生活</a><a href="#">技术</a><a href="#">短记</a><a href="#">归档</a></span>
<button class="hero-theme" type="button" data-theme-toggle aria-label="切换日夜">${moon().svg}</button>
</nav>
<div class="hero-name">
<h1>忘却之庭</h1>
<p>写下来，就可以放心忘掉了。</p>
<span class="pt-seal pt-seal--tall hero-seal" style="--pt-delay: 1.6s">庭主</span>
</div>
</main>
<p class="hero-tools"><button type="button" data-replay>重播入场</button> <button type="button" data-theme-toggle>切换日夜</button></p>
<footer class="foot pt-leaf">
<div class="foot-stream" aria-hidden="true">${span.svg}</div>
<p class="foot-name">忘却之庭</p>
</footer>`,
		css: heroCss,
	};
}

const heroCss = `
body { padding: 0; }
.sheet-bar { padding: var(--s-4) var(--s-6); margin: 0; }
.hero { block-size: max(40rem, 100svh); overflow: hidden; }
.hero .pt-dust { --pt-dust-size: clamp(11rem, 30vw, 26rem); }
.hero-moon { position: absolute; inset-block-start: 15%; inset-inline-start: 11%; }
.hero-stream { position: absolute; inset-block-start: -2%; inset-inline-start: 31%; inline-size: min(38vw, 34rem); }
.hero-stream svg { inline-size: 100%; block-size: auto; }
.hero-flower { position: absolute; inset-block-end: 4%; inset-inline-start: 7%; inline-size: 20rem; block-size: 26rem; display: grid; place-items: center; border: 1px dashed var(--line-strong); color: var(--ink-faint); font-size: var(--fs--1); }
.hero-bar { position: absolute; inset: var(--s-5) var(--s-6) auto; display: flex; align-items: center; gap: var(--s-6); }
.hero-mark { position: relative; z-index: 1; padding: var(--s-2) var(--s-4) var(--s-2) var(--s-2); background: var(--chalk-hi); box-shadow: var(--shadow-sheet); display: flex; align-items: center; gap: var(--s-3); color: var(--ink); text-decoration: none; font-family: var(--f-display); font-weight: var(--w-display); font-size: var(--fs-1); letter-spacing: 0.3em; }
.hero-mark .pt-seal { font-size: var(--fs-1); letter-spacing: 0; }
.hero-links { display: flex; gap: var(--s-5); margin-inline-start: auto; font-size: var(--fs--1); letter-spacing: 0.2em; }
.hero-links a { color: var(--ink); text-decoration: none; }
.hero-theme { display: grid; place-items: center; inline-size: 2.75rem; block-size: 2.75rem; padding: 0; border: 1px solid var(--line); border-radius: var(--r-round); background: var(--chalk-hi); color: inherit; cursor: pointer; font-size: 1rem; }
.hero-theme:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
.hero-name { position: absolute; inset-block-start: 15%; inset-inline-end: 8%; display: flex; flex-direction: row-reverse; align-items: flex-start; gap: var(--s-5); }
.hero-name > * { writing-mode: vertical-rl; }
.hero-name h1 { margin: 0; font-family: var(--f-display); font-weight: var(--w-display); font-size: clamp(3.5rem, 7.5vw, 6.5rem); letter-spacing: 0.12em; line-height: 1; }
.hero-name p { margin: 0; margin-top: 4.5rem; font-family: var(--f-kai); font-size: var(--fs-1); letter-spacing: 0.25em; color: var(--ink-soft); }
.hero-seal { margin-top: 16rem; font-family: var(--f-serif); font-size: var(--fs-1); }
.hero-tools { padding: var(--s-4) var(--s-6); margin: 0; display: flex; gap: var(--s-3); }
.hero-tools button { font: inherit; padding: var(--s-1) var(--s-3); border: 1px solid var(--line-strong); border-radius: var(--r-ctl); background: var(--chalk-hi); color: var(--ink); cursor: pointer; }
.foot { block-size: 16rem; overflow: hidden; }
.foot-stream { position: absolute; inset: 0 0 auto; }
.foot-stream svg { inline-size: 100%; block-size: auto; min-inline-size: 60rem; }
.foot-name { position: absolute; inset-block-end: var(--s-6); inset-inline-start: var(--s-6); margin: 0; font-family: var(--f-display); font-weight: var(--w-display); font-size: var(--fs-3); letter-spacing: 0.3em; }
@media (width < 40rem) {
	.hero { block-size: max(44rem, 100svh); }
	.hero-moon { --pt-moon-size: 9rem; inset-block-start: 12%; inset-inline-start: 6%; }
	.hero-stream { inset-inline-start: -22%; inline-size: 84vw; inset-block-start: -2%; }
	.hero-flower { inline-size: 13rem; block-size: 18rem; inset-inline-start: 10%; }
	.hero-bar { inset-inline: var(--s-4); gap: var(--s-3); }
	.hero-links { display: none; }
	.hero-theme { margin-inline-start: auto; }
	.hero-name { inset-block-start: 11%; inset-inline-end: 6%; gap: var(--s-4); }
	.hero-name p { margin-top: 3rem; font-size: var(--fs-0); }
	.hero-seal { margin-top: 13rem; }
	.foot { block-size: 13rem; }
}
`;

/** 同一样东西并排放日夜两份：局部改 color-scheme 与 --night，一张截图里就能对照。 */
function pair(inner: (side: string) => string, cls = ''): string {
	return `<div class="pair ${cls}"><div class="day">${inner('day')}</div><div class="night">${inner('night')}</div></div>`;
}

/** 分享图用的写死色值版本：当成独立图片放进来，页面上的样式碰不到它们。 */
function shareCard(scheme: Scheme): string {
	const palette = readPalette(readFileSync(join(designDir, 'tokens.css'), 'utf8'), scheme);
	const color = (name: string) => palette[name] as string;
	const leaf = leafArt({ width: 600, height: 315, palette, scheme, scale: 0.6 });
	const river = stream({
		kind: 'span',
		paint: { waterA: color('water-a'), waterB: color('water-b'), gilt: color('gilt') },
	});
	const seal = sealArt('square', color('cinnabar'));
	const img = (svg: string, style: string) =>
		`<img alt="" style="${style}" src="data:image/svg+xml,${encodeURIComponent(svg)}">`;
	return `<div class="share">${img(leaf.svg, 'inset: 0; inline-size: 100%')}${img(river.svg, 'inset: 52% 0 auto; inline-size: 100%')}${img(seal.svg, 'inset: 12% 8% auto auto; inline-size: 9%')}</div>`;
}

function catalog(): Sheet {
	const span = stream({ kind: 'span', seed: 'stream:footer-sample' });
	const seals = `
<div class="row">
<span class="pt-seal">庭</span>
<span class="pt-seal pt-seal--tall v">庭主</span>
<span class="pt-seal pt-seal--wide">忘却之庭</span>
<span class="pt-seal pt-seal--yang">印</span>
<span class="pt-seal pt-seal--yang pt-seal--tall v">庭主</span>
<span class="pt-seal pt-seal--yang pt-seal--wide">花历</span>
<button class="pt-seal pt-seal--wide btn" type="button">发布</button>
</div>`;
	const fans = ['正月', '四月', '腊月']
		.map(
			(m) =>
				`<div class="pt-fan"><div class="pt-fan__face"><span class="slot">${m}的花</span></div></div>`,
		)
		.join('');
	const notes = [
		['', '十二月二日', '图书馆靠窗的位置有太阳，但是也有人打呼。'],
		['pt-tanzaku--malachite', '十二月九日', 'git rebase 到一半断电，重启后一切都在。'],
		['pt-tanzaku--cinnabar', '十二月十一日', '路过花店，水仙已经上架了。'],
	]
		.map(
			([cls, date, text]) => `<div class="pt-tanzaku ${cls}"><small>${date}</small>${text}</div>`,
		)
		.join('');
	return {
		name: 'patterns',
		title: '纹样',
		styles,
		script,
		body: `
<section><h2>金箔地 · 文章题头</h2>
<header class="post-head pt-leaf"><span class="pt-dust pt-dust--tr" aria-hidden="true"></span><p class="meta">生活　冬月　山茶</p><h3>雨停之后去看海</h3><p class="meta">2026 年 11 月 23 日　约 6 分钟</p></header>
<div class="row gap">
<div class="card-img pt-leaf"></div>
<div class="login pt-leaf"><div class="login-card"><span class="pt-seal">庭</span><p>登录忘却之庭</p></div></div>
</div></section>
<section><h2>砂地 · 洒金四角</h2>
<div class="sand pt-sand"><span class="pt-dust"></span><span class="pt-dust pt-dust--tr"></span><span class="pt-dust pt-dust--bl"></span><span class="pt-dust pt-dust--br"></span><div class="paper"><p>正文的纸面永远是平涂的胡粉。砂地只在纸外面，洒金只在角上。</p></div></div>
</section>
<section><h2>霞</h2>
<p class="cap">--a 分隔</p><span class="pt-mist" aria-hidden="true"></span>
<p class="cap">--b 较重的分隔</p><span class="pt-mist pt-mist--b" aria-hidden="true"></span>
<p class="cap">--c 内页页头的底</p>
<header class="page-head"><span class="pt-mist pt-mist--c" aria-hidden="true"></span><h3>归档</h3><p>二〇二六年，共四十二篇</p></header>
</section>
<section><h2>月</h2>
${pair((side) => `<div class="moons"><button class="moon-btn" type="button" aria-label="切换日夜">${moon({ key: side }).svg}</button><span class="pt-moon" style="--pt-moon-size: 8rem"></span></div>`, 'leafy')}
</section>
<section><h2>朱印</h2>
${pair(() => seals)}
${pair(() => seals, 'leafy')}
</section>
<section><h2>团扇</h2>${pair(() => `<div class="row fans">${fans}</div>`)}</section>
<section><h2>短册</h2>${pair(() => `<div class="cord"></div><div class="row notes">${notes}</div>`)}</section>
<section><h2>金线</h2>
<div class="paper rules"><hr class="pt-rule"><hr class="pt-rule pt-rule--knot"><hr class="pt-rule pt-rule--double"></div>
</section>
<section><h2>分享图用的写死色值版本（金箔、流水、朱印）</h2>
<div class="row shares">${shareCard('light')}${shareCard('dark')}</div>
</section>
<section><h2>流水 · 页脚</h2>
<footer class="foot pt-leaf"><div class="foot-stream" aria-hidden="true">${span.svg}</div><p class="foot-name">忘却之庭</p></footer>
</section>`,
		css: catalogCss,
	};
}

export default function patterns(): Sheet[] {
	return [hero(), catalog()];
}

const catalogCss = `
${heroCss.split('@media')[0]}
body { padding: 0 var(--s-6) var(--s-9); }
.sheet-bar { padding-inline: 0; }
section { margin-block-end: var(--s-8); }
h2 { font-size: var(--fs-1); font-weight: var(--w-serif); color: var(--ink-soft); margin-block: 0 var(--s-4); }
.cap { margin: var(--s-4) 0 var(--s-2); font-size: var(--fs--2); color: var(--ink-faint); }
.row { display: flex; flex-wrap: wrap; align-items: center; gap: var(--s-6); }
.gap { margin-block-start: var(--s-5); align-items: stretch; }
.v { writing-mode: vertical-rl; }
.day { color-scheme: light; --night: 0; }
.night { color-scheme: dark; --night: 1; }
.pair { display: grid; grid-template-columns: 1fr 1fr; }
.pair > div { padding: var(--s-6); background: var(--sand); color: var(--ink); }
.pair.leafy > div { background: var(--leaf); }
.post-head { display: grid; align-content: center; gap: var(--s-3); block-size: 22rem; padding-inline: 8%; }
.post-head h3 { margin: 0; font-family: var(--f-display); font-weight: var(--w-display); font-size: var(--fs-6); letter-spacing: 0.08em; line-height: 1.2; }
.post-head .meta { margin: 0; font-size: var(--fs--1); color: var(--ink-soft); letter-spacing: 0.15em; }
.card-img { inline-size: 22rem; aspect-ratio: 4 / 3; }
.login { flex: 1; min-block-size: 18rem; display: grid; place-items: center; }
.login-card { display: grid; justify-items: center; gap: var(--s-4); padding: var(--s-7) var(--s-8); background: var(--chalk-hi); box-shadow: var(--shadow-float); }
.login-card p { margin: 0; letter-spacing: 0.2em; }
.login-card .pt-seal { font-size: var(--fs-3); }
.sand { block-size: 26rem; display: grid; place-items: center; overflow: hidden; }
.paper { max-inline-size: 36rem; padding: var(--s-7); background: var(--chalk); box-shadow: var(--shadow-sheet); }
.paper p { margin: 0; font-size: var(--fs-body); line-height: var(--lh-body); }
.page-head { position: relative; isolation: isolate; overflow: hidden; display: grid; align-content: end; min-block-size: calc((100vw - var(--s-6) * 2) * 320 / 1200); box-sizing: border-box; padding: var(--s-8) 8% var(--s-6); background: var(--sand); }
.page-head .pt-mist { position: absolute; inset: 0 0 auto; z-index: -1; }
.page-head h3 { margin: 0; font-family: var(--f-display); font-weight: var(--w-display); font-size: var(--fs-5); letter-spacing: 0.3em; }
.page-head p { margin: 0; color: var(--ink-soft); font-size: var(--fs--1); }
.moons { display: flex; align-items: center; gap: var(--s-8); }
.moon-btn { display: grid; place-items: center; inline-size: 3.25rem; block-size: 3.25rem; padding: 0; border: 1px solid var(--line); border-radius: var(--r-round); background: var(--chalk-hi); font-size: 1.25rem; cursor: pointer; }
.pt-seal { font-family: var(--f-serif); font-size: var(--fs-2); }
.pt-seal--wide { font-size: var(--fs-1); letter-spacing: 0.15em; }
.btn { font-size: var(--fs-0); }
.leafy .pt-seal { --pt-seal-ground: var(--leaf); }
.fans { justify-content: space-around; }
.slot { color: var(--ink-faint); font-size: var(--fs--1); }
.cord { block-size: 2px; margin-block-end: calc(var(--s-1) * -1); background: var(--leaf-deep); }
.notes { align-items: flex-start; justify-content: space-around; }
.pt-tanzaku small { display: block; margin-inline-start: var(--s-3); font-size: var(--fs--2); color: var(--cinnabar); letter-spacing: 0.1em; }
.rules { max-inline-size: none; }
.foot { margin-inline: calc(var(--s-6) * -1); }
.share { position: relative; inline-size: 600px; aspect-ratio: 600 / 315; overflow: hidden; box-shadow: var(--shadow-float); }
.share img { position: absolute; }
`;
