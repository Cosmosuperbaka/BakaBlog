/**
 * 一款字体的字宽表。字体构建管线从字体文件导出它，排版引擎靠它在不测量页面的前提下算出行宽。
 * 字宽完全一致的几个字重（例如同一款字体的各个粗细）共用一张表。
 */
export interface FontTable {
	/** 字体的 unitsPerEm，表里的宽度都以它为单位。 */
	unitsPerEm: number;
	/**
	 * 行程编码的前进宽：`[起始码位, 个数, 宽度]`，按码位升序、互不重叠。
	 *
	 * 表可以只对一批给定的字符有效：静态站点只收全站用到的字，这时一段行程允许跨过没收录的码位，
	 * 好让成片的汉字并成一条。所以查到宽度不代表字体里有这个字，表的适用范围由生成它的一方保证。
	 */
	advances: readonly (readonly [start: number, count: number, width: number])[];
}

/** 查一个码位的前进宽，单位 em。表里没有时返回 `undefined`。 */
export function advanceOf(table: FontTable, codePoint: number): number | undefined {
	const runs = table.advances;
	let low = 0;
	let high = runs.length - 1;
	while (low <= high) {
		const middle = (low + high) >> 1;
		const run = runs[middle];
		if (!run) return undefined;
		if (codePoint < run[0]) high = middle - 1;
		else if (codePoint >= run[0] + run[1]) low = middle + 1;
		else return run[2] / table.unitsPerEm;
	}
	return undefined;
}
