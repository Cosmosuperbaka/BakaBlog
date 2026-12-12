/** 正文的大纲：直接从源码取标题与行号，跳过代码块与公式块里的 `#`。 */

export interface OutlineItem {
	depth: number;
	text: string;
	line: number;
}

/** 标题文字里去掉行内标记，只留读者看得到的字。 */
function plain(text: string) {
	return text
		.replace(/\s+#+\s*$/, '')
		.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
		.replace(/\[\^[^\]]+\]/g, '')
		.replace(/\{([^{}|]+)\|[^{}]+\}/g, '$1')
		.replace(/(\*\*|__|\*|_|~~|==|\|\||`)/g, '')
		.trim();
}

export function outline(source: string): OutlineItem[] {
	const items: OutlineItem[] = [];
	const lines = source.split(/\r\n?|\n/);
	let fence: string | null = null;
	let prev = '';
	for (const [i, line] of lines.entries()) {
		if (fence) {
			if (line.trim().startsWith(fence) && line.trim().replace(/[`~$]/g, '') === '') fence = null;
			prev = '';
			continue;
		}
		const open = /^ {0,3}(`{3,}|~{3,}|\$\$)/.exec(line);
		if (open) {
			const rest = line.slice(open[0].length);
			// 单行的 $$…$$ 不开块。
			if (!(open[1] === '$$' && /\S.*\$\$\s*$/.test(rest))) fence = open[1] as string;
			prev = '';
			continue;
		}
		const atx = /^ {0,3}(#{1,6})[ \t]+(.+)$/.exec(line);
		if (atx)
			items.push({ depth: (atx[1] as string).length, text: plain(atx[2] as string), line: i + 1 });
		else if (
			/^ {0,3}(=+|-+)\s*$/.test(line) &&
			prev.trim() &&
			!/^\s*([-*+]|\d+[.)])\s/.test(prev) &&
			!/^ {0,3}[>|]/.test(prev)
		)
			items.push({ depth: line.trim()[0] === '=' ? 1 : 2, text: plain(prev), line: i });
		prev = line;
	}
	return items.filter((item) => item.text !== '');
}

/** 光标在第 line 行时所在的章节：之前最近的一个标题。 */
export function currentSection(items: readonly OutlineItem[], line: number): number {
	let found = -1;
	for (const [i, item] of items.entries()) {
		if (item.line <= line) found = i;
		else break;
	}
	return found;
}
