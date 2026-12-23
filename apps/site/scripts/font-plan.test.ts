import { expect, it } from 'vitest';
import { missingHan, searchPlan, subsetPlan, textFor, withPreload } from './font-plan.ts';

const byFace = (plan: ReturnType<typeof subsetPlan>, id: string) =>
	plan.filter((piece) => piece.face.id === id);

it('每个字只进它真正用到的那一档宋体', () => {
	const usage = textFor(
		'<h1 data-font="black">题</h1><p>文<b data-font="bold">粗</b><i data-font="latin">年</i></p><span data-font="brand">庭</span><script>不算</script>',
	);
	expect(usage).toMatchObject({ serif: '文年', bold: '粗', black: '题庭', mono: '' });
	expect(() => textFor('<p data-font="kai">字</p>')).toThrow('kai');
});

it('正文里的标题、加粗、大字引文和代码按正文样式取字面', () => {
	const usage = textFor(
		'<h2>外</h2><div class="prose"><h2>标<span class="mord cjk_fallback">式</span><a class="md-anchor">#</a></h2><h4>小</h4><p><span class="md-dropcap">首</span>段<strong>重</strong><code>码</code></p><blockquote class="md-pull"><p>引</p></blockquote><table><th>头</th></table><figure class="md-code"><figcaption><span>Shell</span><button class="md-copy" data-done="已复制">复制</button></figcaption></figure></div>',
	);
	expect([...usage.black].sort()).toEqual([...'标#首引'].sort());
	expect([...usage.bold].sort()).toEqual([...'小重头已复制'].sort());
	expect(usage.mono).toBe('码Shel');
	for (const char of '外段码式↑■') expect(usage.serif).toContain(char);
	expect(usage.serif).not.toContain('标');
});

it('占位文字与表单脚本写进页面的提示也算用字', () => {
	const usage = textFor(
		'<form class="ui-form"><input placeholder="找"><button data-font="bold" data-busy="正在提交…">交</button></form>',
	);
	for (const char of '找没能连上网络') expect(usage.serif).toContain(char);
	for (const char of '正在提交…') expect(usage.bold).toContain(char);
});

it('共享片与本页片互斥，没用到的字面不出片，西文字面整份输出', () => {
	const usage = { serif: '甲乙', bold: '丙', black: '', mono: 'x' };
	const plan = subsetPlan(usage, '甲天');
	const [shared, page] = byFace(plan, 'serif-400');
	expect(shared).toMatchObject({ id: 'shared', text: '甲天', ranged: true });
	expect(page?.text).toBe('乙');
	expect(byFace(plan, 'serif-700')[0]?.text).toBe('丙');
	expect(byFace(plan, 'serif-900')).toEqual([]);
	expect(plan.filter((piece) => piece.id === 'whole').length).toBe(8);
});

it('搜索只收索引区内的正文与主标题，跳过忽略区', () => {
	const page = textFor(
		'<nav>导航</nav><article data-pagefind-body data-pagefind-meta="kind:文章 · 生活"><h1>题</h1>甲<aside data-pagefind-ignore>乙</aside><a data-footnote-backref>↩</a></article>',
	);
	expect(page.indexed).toBe('文章 ·生活题甲');
	expect(page.titles).toBe('题');
	expect(textFor('<h1>友链</h1>').indexed).toBe('');
});

it('搜索页首屏只裁本页的字，结果用字分成互不重叠的小片', () => {
	const search = textFor('<h1 data-font="black">搜索</h1><b data-font="bold">文章</b><p>找</p>');
	const body = Array.from({ length: 150 }, (_, i) => String.fromCodePoint(0x5000 + i)).join('');
	const article = textFor(`<article data-pagefind-body><h1>𠮷海</h1>${body}</article>`);
	const plan = searchPlan(search, [search, article]);
	for (const [id, expected, absent] of [
		['serif-400', `找${body}没有找到处`, '鹊'],
		['serif-700', '文章𠮷海', body[0]],
	] as const) {
		const pieces = byFace(plan, id);
		const text = pieces.map((piece) => piece.text).join('');
		expect(pieces.every((piece) => piece.ranged)).toBe(true);
		expect([...text]).toHaveLength(new Set(text).size);
		for (const char of expected) expect(text).toContain(char);
		expect(text).not.toContain(absent);
		expect(pieces[0]?.text).not.toContain('𠮷');
	}
	expect(byFace(plan, 'serif-900')).toHaveLength(1);
});

it('只报宋体里没有的汉字与中文标点', () => {
	expect(
		missingHan([
			{ family: 'Baka Serif', missing: '𰻝🎉〱é' },
			{ family: 'Baka Serif Black', missing: '𰻝𠮷' },
			{ family: 'Baka Mono', missing: '码' },
		]),
	).toEqual(['𰻝', '〱', '𠮷']);
});

it('预加载正文与站名两片，优先用共享片；找不到插入点时报错', () => {
	const html = '<head><link rel="stylesheet" href="/fonts/tokens.css"></head>';
	const file = { family: 'Baka Serif', weight: 400, italic: false };
	const files = [
		{ ...file, id: 'page', url: '/page.woff2' },
		{ ...file, id: 'shared', url: '/shared.woff2' },
		{ id: 'whole', family: 'Baka Fraunces', weight: 900, italic: true, url: '/brand.woff2' },
	];
	const out = withPreload(html, files);
	expect(out.match(/rel="preload"/gu)).toHaveLength(2);
	expect(out).toContain('/shared.woff2');
	expect(out).toContain('/brand.woff2');
	expect(withPreload(html, files.slice(0, 1))).toContain('/page.woff2');
	expect(() => withPreload('<head></head>', files)).toThrow('令牌样式表');
});
