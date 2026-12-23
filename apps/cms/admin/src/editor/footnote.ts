/** 正文里下一个没用过的脚注编号。 */
export function nextFootnote(text: string): string {
	const used = new Set([...text.matchAll(/\[\^(\d+)\]/g)].map((m) => Number(m[1])));
	let n = 1;
	while (used.has(n)) n++;
	return String(n);
}
