/** 一段文字，记着每个字在正文的第几行。 */
export class Passage {
	text = '';
	readonly #starts: { index: number; line: number }[] = [];
	/** 接上一截文字，里面有换行时往后数行号。 */
	add(text: string, line: number) {
		for (const part of text.split(/(?<=\n|\r(?!\n))/)) {
			this.#starts.push({ index: this.text.length, line: line++ });
			this.text += part;
		}
	}
	/** 第 index 个字在正文的第几行。 */
	lineAt(index: number) {
		let low = 0;
		let high = this.#starts.length;
		while (low < high) {
			const middle = (low + high) >> 1;
			if ((this.#starts[middle] as { index: number }).index <= index) low = middle + 1;
			else high = middle;
		}
		return this.#starts[low - 1]?.line ?? 1;
	}
}
