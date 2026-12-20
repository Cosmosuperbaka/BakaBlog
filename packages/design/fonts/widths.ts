import type { FontTable } from '@bakablog/typeset/font';
import { Blob, Font, Face as HbFace } from 'harfbuzzjs';
import { includesIgnoredCodePoint } from './charset.ts';
import type { Face, WidthGroup } from './faces.ts';

export const widthGroups = ['serif', 'bold', 'black', 'mono'] as const satisfies WidthGroup[];
export type Tables = Record<WidthGroup, FontTable>;

export function readWidths(sfnt: Buffer) {
	const face = new HbFace(new Blob(sfnt));
	const font = new Font(face);
	const widths = new Map<number, number>();
	for (const cp of face.collectUnicodes()) {
		if (includesIgnoredCodePoint(cp)) continue;
		const glyph = font.nominalGlyph(cp);
		if (glyph !== undefined) widths.set(cp, font.glyphHAdvance(glyph));
	}
	if (!widths.size) throw new Error('字体没有可读取的 cmap');
	return { unitsPerEm: face.upem, widths };
}
/** 站点行程可跨越未请求的码位，但须保留明确缺字和被忽略的码位。 */
export function encodeWidths(
	unitsPerEm: number,
	widths: ReadonlyMap<number, number>,
	requested?: readonly number[],
): FontTable {
	const advances: [number, number, number][] = [];
	let last: [number, number, number] | undefined;
	for (const cp of requested ?? [...widths.keys()].sort((a, b) => a - b)) {
		const width = widths.get(cp);
		if (width === undefined) {
			last = undefined;
			continue;
		}
		if (
			last &&
			last[2] === width &&
			(last[0] + last[1] === cp ||
				(requested && !includesIgnoredCodePoint(last[0] + last[1], cp - 1)))
		)
			last[1] = cp - last[0] + 1;
		else {
			last = [cp, 1, width];
			advances.push(last);
		}
	}
	return { unitsPerEm, advances };
}

export function groupTables(
	entries: readonly { face: Face; table: FontTable }[],
	requested?: Record<WidthGroup, Set<number>>,
	holes?: Record<WidthGroup, Set<number>>,
): Tables {
	const result = {} as Tables;
	for (const group of widthGroups) {
		const widths = new Map<number, number>();
		let upem = 0;
		for (const { face, table } of entries.filter((entry) => entry.face.widthGroup === group)) {
			if (upem && upem !== table.unitsPerEm) throw new Error(`${face.source} 的 unitsPerEm 不一致`);
			upem = table.unitsPerEm;
			for (const [start, count, width] of table.advances) {
				for (let cp = start; cp < start + count; cp++) {
					const old = widths.get(cp);
					if (old !== undefined && old !== width)
						throw new Error(
							`${face.source} U+${cp.toString(16).toUpperCase()} 前进宽不一致：${old} / ${width}`,
						);
					widths.set(cp, width);
				}
			}
		}
		// 同一码位只要有请求它的字面缺字，组表就保留空洞，由调用方选择回退字体。
		for (const cp of holes?.[group] ?? []) widths.delete(cp);
		const chars = requested && [...requested[group]].sort((a, b) => a - b);
		result[group] = encodeWidths(upem || 1, widths, chars);
	}
	return result;
}
