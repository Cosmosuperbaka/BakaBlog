/** 代码围栏开头那一行：语言、文件名与要强调的行。渲染、检查与可视编辑都从这里读。 */
import { decodeString } from 'micromark-util-decode-string';

export interface Fence {
	/** 围栏本身，例如三个反引号；缩进写的代码块没有围栏，是空的。 */
	mark: string;
	/** 作者写的语言，原样留着。 */
	lang: string;
	title: string;
	/** 要强调的行，例如 `2,4-6`。 */
	lines: string;
	/** 认不出来的部分，不起作用。 */
	rest: string;
}

/** 文件名用双引号、单引号括起来或直接写都行；花括号里是行号。 */
const PART =
	/(?<![^\s}])title=(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'|([^\s"'{]+))|\{([\d,\s-]+)\}/g;

/** source 是代码块的原文，从围栏开始。 */
export function readFence(source: string): Fence {
	const [, mark = '', info = ''] = /^(`{3,}|~{3,})([^\r\n]*)/.exec(source) ?? [];
	const line = info.replaceAll('\0', '\uFFFD').trim();
	const lang = /^(?!title=)[^\s{]+/.exec(line)?.[0] ?? '';
	const lines: string[] = [];
	let title = '';
	const rest = line
		.slice(lang.length)
		.replace(PART, (_, double?: string, single?: string, bare?: string, range?: string) => {
			if (range === undefined) title = decodeString(double ?? single ?? bare ?? '');
			else lines.push(range);
			return ' ';
		})
		.trim();
	return { mark, lang: decodeString(lang), title, lines: lines.join(), rest };
}
