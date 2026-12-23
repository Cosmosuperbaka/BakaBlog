/** 发布前检查的规则。只看 readBody 读好的结果，自己不解析正文。 */
import type { LintIssue } from '@bakablog/contract';
import type { Reading } from './reading.ts';
import type { Excess } from './render/budget.ts';

/** 文章里除正文以外要检查的部分。 */
export interface LintInput {
	summary: string;
	tags: readonly string[];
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

const POST_LINK = /^\/posts\/([^/#?]+)\/?(?:[#?].*)?$/;
const HALFWIDTH_BETWEEN_HAN = /(?<=\p{Script=Han})[,;:!?](?=\p{Script=Han})/gu;
const DOT_ELLIPSIS = /(?<=\p{Script=Han})\.{3,}|。{3,}/gu;

/** 去掉地址里的查询与片段，剩下的才是媒体路径。 */
function mediaPath(target: string): string {
	return target.replace(/[#?].*$/, '');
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
		const path = mediaPath(url);
		if (url.startsWith('/media/')) {
			if (!context.mediaPaths.has(path))
				report('error', 'media-missing', `图片 ${quote(path)} 不在媒体库里。`, line);
		} else if (/^https?:\/\//.test(url))
			report(
				'warning',
				'image-external',
				'图片引用了站外地址，对方失效后图片会丢失；建议先上传到媒体库。',
				line,
			);
	}

	for (const { url, line } of reading.links) {
		const slug = POST_LINK.exec(url)?.[1];
		if (slug !== undefined && !context.postSlugs.has(slug))
			report('error', 'link-broken', `站内链接指向的文章 ${quote(slug)} 不存在或尚未发布。`, line);
		const path = mediaPath(url);
		if (url.startsWith('/media/') && !context.mediaPaths.has(path))
			report('error', 'media-missing', `链接的文件 ${quote(path)} 不在媒体库里。`, line);
	}

	// 同一行里同一类标点问题只提一次。
	const noted = new Set<string>();
	for (const passage of reading.passages) {
		const each = (code: string, pattern: RegExp, message: (found: string) => string) => {
			for (const match of passage.text.matchAll(pattern)) {
				const line = passage.lineAt(match.index);
				if (noted.has(`${code}:${line}`)) continue;
				noted.add(`${code}:${line}`);
				report('hint', code, message(match[0]), line);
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

/** 检查一篇文章：摘要与标签，加上正文。 */
export function lintPost(input: LintInput, reading: Reading, context: LintContext): LintIssue[] {
	const issues: LintIssue[] = [];
	if (!input.summary.trim())
		issues.push({
			level: 'warning',
			code: 'summary-missing',
			message: '没有写摘要，列表与分享卡片会直接截取正文开头。',
			line: null,
		});
	if (!input.tags.length)
		issues.push({
			level: 'hint',
			code: 'tags-missing',
			message: '没有标签，文末的标签栏会空着，订阅与搜索也少一条线索。',
			line: null,
		});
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
