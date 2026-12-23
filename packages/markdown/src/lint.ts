/** 发布前检查的规则。只看 readBody 读好的结果，自己不解析正文。 */
import type { LintIssue, MediaRef } from '@bakablog/contract';
import { webUrl } from './address.ts';
import type { MistakeKind } from './mistakes.ts';
import type { Reading } from './reading.ts';
import type { Excess } from './render/budget.ts';
import { isAllowedTag } from './render/html.ts';
import { callouts } from './render/parse.ts';

/** 文章里除正文以外要检查的部分。 */
export interface LintInput {
	summary: string;
	tags: readonly string[];
	cover: MediaRef | null;
}

/** 检查失效引用所需的站内现状。 */
export interface LintContext {
	/** 媒体库里全部文件的路径，形如 `/media/<id>/<filename>`。 */
	mediaPaths: ReadonlySet<string>;
	/** 可以被链接到的文章 slug，含正在检查的这一篇。 */
	postSlugs: ReadonlySet<string>;
}

const excess: Record<Excess, string> = {
	depth: '这里套了太多层',
	marks: '这一段的标记太密',
	footnotes: '脚注引用太多',
	'footnote-candidates': '脚注引用太多',
	definitions: '链接定义太多',
};

type Rule = [level: LintIssue['level'], message: (text: string) => string];
const mistakes: Record<MistakeKind, Rule> = {
	'bold-unpaired': ['hint', () => '这里的 ** 没有配对，会原样显示；加粗的 ** 要紧贴文字。'],
	'callout-unknown': [
		'warning',
		(kind) =>
			`没有「${kind}」这种提示块，会当成普通引用；可以用 ${[...callouts.keys()].join('、').toUpperCase()}。`,
	],
	'code-indented': ['hint', () => '这一行前面空了四格以上，会显示成代码块。'],
	'container-unclosed': [
		'warning',
		(name) => `:::${name} 没有用单独一行的 ::: 收尾，后面的内容都会算进去。`,
	],
	'definition-hidden': [
		'warning',
		(text) => `「${quote(text)}」会被当成链接定义，整行不显示；在 [ 前面加反斜杠就照常显示。`,
	],
	'directive-unknown': ['warning', directive],
	'fence-info': [
		'hint',
		(text) =>
			`代码块开头的「${quote(text)}」不起作用；文件名写成 title="…"，要强调的行写成 {2,4-6}。`,
	],
	'fence-language': [
		'hint',
		(lang) => `没有「${quote(lang)}」的着色，只会显示名字；能着色的语言见正文写法说明。`,
	],
	'fence-unclosed': [
		'warning',
		(fence) => `代码块没有用单独一行的 ${quote(fence)} 收尾，后面的内容都会算进代码。`,
	],
	'footnote-undefined': ['warning', (text) => `脚注 ${text} 没有对应的注释内容，会原样显示。`],
	'footnote-unused': ['warning', (text) => `脚注 ${quote(text)} 没有被引用，注释内容不会显示。`],
	'heading-space': ['warning', (marks) => `${marks} 后面空一格才是标题，现在会原样显示。`],
	'heading-underline': [
		'hint',
		() => '下一行的 --- 会把这一段变成标题；要画分隔线，就在中间空一行。',
	],
	'html-unsupported': [
		'warning',
		(name) =>
			isAllowedTag(name)
				? `<${name}> 写在这里不起作用，会原样显示。`
				: `不支持 <${quote(name)}> 标签，会原样显示。`,
	],
	'link-malformed': [
		'warning',
		() => '链接没有写完整，会原样显示：方括号后面要紧跟半角括号，地址里不能有空格。',
	],
	'list-space': [
		'hint',
		(line) =>
			line.includes('、')
				? '这几行会接成一段；要排成列表，把「1、」写成「1. 」，点后面空一格。'
				: '列表的符号后面要空一格，现在这几行会接成一段。',
	],
	'math-loose': [
		'warning',
		(text) => `${quote(text)} 像是公式，但没有认出来：$ 要紧贴公式，公式里的标点用半角。`,
	],
	'math-unpaired': ['warning', () => '这里的 $$ 没有配对，公式会原样显示。'],
	'table-malformed': [
		'warning',
		() => '表格没有认出来，会原样显示：第二行要写成 | --- | --- |，列数和表头一致。',
	],
};

function directive(text: string) {
	if (/^:+\s*$/.test(text)) return '多出一行 :::，前面没有与它配对的开头，会原样显示。';
	if (/^:+\s/.test(text)) return '::: 和名字之间不能有空格，这一行会原样显示。';
	if (/^:::+details\s*[^\s[{]/.test(text))
		return '折叠块的标题要写在方括号里：:::details[标题]。现在会原样显示。';
	return `没有认出「${quote(text)}」，会原样显示；能用的写法见正文写法说明。`;
}

const POST_LINK = /^\/posts\/([^/#?]+)\/?(?:[#?].*)?$/;
const HALFWIDTH_BETWEEN_HAN = /(?<=\p{Script=Han})[,;:!?](?=\p{Script=Han})/gu;
const DOT_ELLIPSIS = /(?<=\p{Script=Han})\.{3,}|。{3,}/gu;

/** 去掉地址里的查询与片段，剩下的才是媒体路径。 */
function mediaPath(target: string): string {
	return target.replace(/[#?].*$/, '');
}

/** 媒体库里有没有这个文件。地址里的汉字写成原字或百分号编码都行，库里存的是编码后的。 */
function stored(url: string, { mediaPaths }: LintContext) {
	const path = mediaPath(url);
	if (mediaPaths.has(path)) return true;
	try {
		return mediaPaths.has(encodeURI(decodeURI(path)));
	} catch {
		return false;
	}
}

/** `#` 开头的地址跳得到地方。`#` 与 `#top` 是页首，脚注的锚点由前台生成。 */
function hasAnchor(url: string, anchors: ReadonlySet<string>) {
	let id = url.slice(1);
	try {
		id = decodeURIComponent(id);
	} catch {}
	return /^(?:top|(?:fn|fnref)-.*)?$/s.test(id) || anchors.has(id);
}

/** 提示里引用正文片段的字数上限。地址可以任意长，整条提示却受契约的长度限制。 */
const QUOTE_LIMIT = 80;

/** 把引用进提示的正文片段截到上限以内，按字符截，不拆开代理对。 */
function quote(value: string): string {
	const chars = Array.from(value);
	return chars.length > QUOTE_LIMIT ? `${chars.slice(0, QUOTE_LIMIT - 1).join('')}…` : value;
}

/**
 * 检查一篇正文。只报能确定的问题：失效的引用报 error，影响读者的缺漏报 warning，写法上的建议报 hint。
 * 代码与公式里的内容不检查。结果按行号排。
 */
export function lintBody(reading: Reading, context: LintContext): LintIssue[] {
	const issues: LintIssue[] = [];
	const report = (
		level: LintIssue['level'],
		code: string,
		message: string,
		line: number | null = null,
	) => issues.push({ level, code, message, line });

	if (reading.empty) report('error', 'body-empty', '正文是空的。');
	if (reading.plain)
		report(
			'error',
			'body-plain',
			`${excess[reading.plain.reason]}，前台会把整篇按原文显示。`,
			reading.plain.line,
		);

	let previous = 0;
	for (const { depth, line } of reading.sections) {
		if (!previous && depth > 2)
			report('hint', 'heading-skip', '正文的第一个标题请从二级起。', line);
		if (depth === 1)
			report(
				'warning',
				'heading-h1',
				'正文里用了一级标题，会和文章标题重复；章节请从二级标题起。',
				line,
			);
		else if (previous > 0 && depth > previous + 1)
			report('hint', 'heading-skip', `标题从 ${previous} 级直接跳到了 ${depth} 级。`, line);
		previous = depth;
	}

	for (const { url, alt, line } of reading.images) {
		if (!alt.trim())
			report(
				'warning',
				'image-alt-missing',
				'图片没有替代文字，读屏软件读不到它，图片加载失败时也没有说明。',
				line,
			);
		if (!url.startsWith('/media/'))
			report(
				'error',
				'image-external',
				'前台只显示媒体库里的图片，这一张只会留下替代文字；请先上传到媒体库。',
				line,
			);
		else if (!stored(url, context))
			report('error', 'media-missing', `图片 ${quote(mediaPath(url))} 不在媒体库里。`, line);
	}

	for (const { url, line } of reading.links) {
		const slug = POST_LINK.exec(url)?.[1];
		if (!webUrl(url, true))
			report(
				'warning',
				'link-unusable',
				url ? `链接的地址 ${quote(url)} 用不了，只会显示文字。` : '链接没有写地址，只会显示文字。',
				line,
			);
		else if (url.startsWith('#')) {
			if (!hasAnchor(url, reading.anchors))
				report('warning', 'anchor-broken', `正文里没有锚点 ${quote(url)} 对应的标题。`, line);
		} else if (slug !== undefined) {
			if (!context.postSlugs.has(slug))
				report(
					'error',
					'link-broken',
					`站内链接指向的文章 ${quote(slug)} 不存在或尚未发布。`,
					line,
				);
		} else if (url.startsWith('/media/')) {
			if (!stored(url, context))
				report(
					'error',
					'media-missing',
					`链接的文件 ${quote(mediaPath(url))} 不在媒体库里。`,
					line,
				);
		} else if (!/^(?:[a-z][a-z\d+.-]*:|[/?.])/i.test(url))
			report(
				'warning',
				'link-relative',
				`链接的地址 ${quote(url)} 前面没有 https://，会被当成站内的页面。`,
				line,
			);
	}

	// 同一行里同一类问题只提一次。
	const noted = new Set<string>();
	const once = (code: string, line: number) => {
		const key = `${code}:${line}`;
		return !noted.has(key) && noted.add(key);
	};
	for (const { kind, line, text } of reading.mistakes) {
		const [level, message] = mistakes[kind];
		if (once(kind, line)) report(level, kind, message(text), line);
	}
	for (const passage of reading.passages) {
		const each = (code: string, pattern: RegExp, message: (found: string) => string) => {
			for (const match of passage.text.matchAll(pattern)) {
				const line = passage.lineAt(match.index);
				if (once(code, line)) report('hint', code, message(match[0]), line);
			}
		};
		each(
			'punct-halfwidth',
			HALFWIDTH_BETWEEN_HAN,
			(found) => `汉字之间用了半角的「${found}」，建议改成全角标点。`,
		);
		each('punct-ellipsis', DOT_ELLIPSIS, () => '省略号建议写成「……」。');
	}
	return issues.sort((a, b) => (a.line ?? 0) - (b.line ?? 0));
}

/** 检查一篇文章：摘要、标签与封面，加上正文。 */
export function lintPost(input: LintInput, reading: Reading, context: LintContext): LintIssue[] {
	const issues: LintIssue[] = [];
	const report = (level: LintIssue['level'], code: string, message: string) =>
		issues.push({ level, code, message, line: null });
	const { summary, tags, cover } = input;
	if (!summary.trim())
		report('warning', 'summary-missing', '没有写摘要，列表与分享卡片会直接截取正文开头。');
	if (!tags.length)
		report('hint', 'tags-missing', '没有标签，文末的标签栏会空着，订阅与搜索也少一条线索。');
	if (!cover) report('hint', 'cover-missing', '没有封面，首页与列表里只有文字。');
	else if (![...context.mediaPaths].some((path) => path.startsWith(`/media/${cover.mediaId}/`)))
		report('error', 'cover-broken', '封面图不在媒体库里，前台不会显示。');
	else if (!cover.alt.trim())
		report('warning', 'cover-alt-missing', '封面没有替代文字，读屏软件读不到它。');
	return [...issues, ...lintBody(reading, context)];
}

/** 发布前在服务端把图表和公式都试排一遍。编辑器里由预览线程处理，画不出来时直接看得到。 */
export async function lintFigures({ diagrams, formulas }: Reading): Promise<LintIssue[]> {
	const issues: LintIssue[] = [];
	const report = (code: string, message: string, line: number) =>
		issues.push({ level: 'warning', code, message, line });
	if (diagrams.length) {
		const { drawDiagram } = await import('./render/diagram.ts');
		for (const { value, line } of diagrams) {
			const result = await drawDiagram(value);
			if ('error' in result)
				report('mermaid-render', `${result.error}，将显示源码。`, line + (result.line ?? 0));
		}
	}
	if (formulas.length) {
		const { drawFormula } = await import('./render/formula.ts');
		for (const { value, display, line } of formulas) {
			const { properties } = await drawFormula(value, display);
			if (properties.dataError !== undefined)
				report('math-render', `公式 ${quote(value)} 排不出来，将显示源码。`, line);
		}
	}
	return issues;
}
