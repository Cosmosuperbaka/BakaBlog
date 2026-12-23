import type { LintIssue } from '@bakablog/contract';
import { inlineLinks, inlineText, stripInlineVerbatim } from './inline.ts';
import { sourceLines } from './lines.ts';

/** 要检查的文章；只取检查用得到的字段。 */
export interface LintInput {
	summary: string;
	tags: readonly string[];
	body: string;
}

/** 检查失效引用所需的站内现状。 */
export interface LintContext {
	/** 媒体库里全部文件的路径，形如 `/media/<id>/<filename>`。 */
	mediaPaths: ReadonlySet<string>;
	/** 可以被链接到的文章 slug，含正在检查的这一篇。 */
	postSlugs: ReadonlySet<string>;
}

const POST_LINK = /^\/posts\/([^/#?]+)\/?(?:[#?].*)?$/;
const HALFWIDTH_BETWEEN_HAN = /(?<=\p{Script=Han})[,;:!?](?=\p{Script=Han})/u;
const DOT_ELLIPSIS = /(?<=\p{Script=Han})\.{3,}|。{3,}/u;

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
 * 即时文字检查。只报能确定的问题：失效的引用报 error，影响读者的缺漏报 warning，写法上的建议报 hint。
 * 代码与公式里的内容不检查。
 */
export function lintPost(input: LintInput, context: LintContext): LintIssue[] {
	const issues: LintIssue[] = [];
	const report = (level: LintIssue['level'], code: string, message: string, line: number | null) =>
		issues.push({ level, code, message, line });

	if (input.body.trim() === '') report('error', 'body-empty', '正文是空的。', null);
	if (input.summary.trim() === '') {
		report('warning', 'summary-missing', '没有写摘要，列表与分享卡片会直接截取正文开头。', null);
	}
	if (input.tags.length === 0) {
		report('hint', 'tags-missing', '没有标签，文末的标签栏会空着，订阅与搜索也少一条线索。', null);
	}

	let lastLevel = 0;
	for (const line of sourceLines(input.body)) {
		if (line.verbatim) continue;
		const source = stripInlineVerbatim(line.text);

		const heading = /^ {0,3}(#{1,6})\s+\S/.exec(source)?.[1];
		if (heading) {
			const level = heading.length;
			if (level === 1) {
				report(
					'warning',
					'heading-h1',
					'正文里用了一级标题，会和文章标题重复；章节请从二级标题起。',
					line.number,
				);
			} else if (lastLevel > 0 && level > lastLevel + 1) {
				report(
					'hint',
					'heading-skip',
					`标题从 ${lastLevel} 级直接跳到了 ${level} 级。`,
					line.number,
				);
			}
			lastLevel = level;
		}

		const links = inlineLinks(source).filter((link) => link.target !== '');
		for (const { image, label, target } of links) {
			if (!image) {
				const slug = POST_LINK.exec(target)?.[1];
				if (slug !== undefined && !context.postSlugs.has(slug)) {
					report(
						'error',
						'link-broken',
						`站内链接指向的文章 ${quote(slug)} 不存在或尚未发布。`,
						line.number,
					);
				}
				if (target.startsWith('/media/') && !context.mediaPaths.has(mediaPath(target))) {
					report(
						'error',
						'media-missing',
						`链接的文件 ${quote(mediaPath(target))} 不在媒体库里。`,
						line.number,
					);
				}
				continue;
			}
			if (label.trim() === '') {
				report(
					'warning',
					'image-alt-missing',
					'图片没有替代文字，读屏软件读不到它，图片加载失败时也没有说明。',
					line.number,
				);
			}
			if (target.startsWith('/media/')) {
				const path = mediaPath(target);
				if (!context.mediaPaths.has(path)) {
					report('error', 'media-missing', `图片 ${quote(path)} 不在媒体库里。`, line.number);
				}
			} else if (/^https?:\/\//.test(target)) {
				report(
					'warning',
					'image-external',
					'图片引用了站外地址，对方失效后图片会丢失；建议先上传到媒体库。',
					line.number,
				);
			}
		}

		// 标点检查只看文字本身：图片、链接地址、标签与裸网址都不算。
		const text = inlineText(source, links);
		const halfwidth = HALFWIDTH_BETWEEN_HAN.exec(text)?.[0];
		if (halfwidth) {
			report(
				'hint',
				'punct-halfwidth',
				`汉字之间用了半角的「${halfwidth}」，建议改成全角标点。`,
				line.number,
			);
		}
		if (DOT_ELLIPSIS.test(text)) {
			report('hint', 'punct-ellipsis', '省略号建议写成「……」。', line.number);
		}
	}

	return issues;
}

/** 发布前在服务端额外试画。编辑器主线程只做同步检查，图表由预览线程处理。 */
export async function lintPostForPublish(
	input: LintInput,
	context: LintContext,
): Promise<LintIssue[]> {
	const issues = lintPost(input, context);
	if (!/(?:`{3,}|~{3,})/.test(input.body)) return issues;
	const { parse } = await import('./render/parse.ts');
	const { drawDiagram } = await import('./render/diagram.ts');
	const { slots } = parse(input.body);
	for (const slot of slots) {
		if (slot.type !== 'code' || slot.lang?.toLowerCase() !== 'mermaid') continue;
		const result = await drawDiagram(slot.value);
		if ('error' in result)
			issues.push({
				level: 'warning',
				code: 'mermaid-render',
				message: `${result.error}，将显示源码。`,
				line: slot.position ? slot.position.start.line + (result.line ?? 0) : null,
			});
	}
	return issues;
}
