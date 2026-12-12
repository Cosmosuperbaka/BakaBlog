/** 折枝花与各种纹样生成 SVG 字符串时共用的小工具。 */

import { hashSeed } from './seed.ts';

/** 一幅生成好的图：完整的 svg 标签，与它画框的宽高（也就是 viewBox 的宽高）。 */
export interface Drawing {
	svg: string;
	width: number;
	height: number;
}

/** 坐标与长度的写法：最多保留给定位数的小数，去掉多余的 0。 */
export function num(value: number, digits = 1): string {
	if (!Number.isFinite(value)) throw new RangeError(`坐标不是有限数：${value}`);
	const rounded = Number(value.toFixed(digits));
	return String(Object.is(rounded, -0) ? 0 : rounded);
}

/** 一个点的写法：`x y`。 */
export function point(x: number, y: number, digits = 1): string {
	return `${num(x, digits)} ${num(y, digits)}`;
}

const entities: Record<string, string> = {
	'&': '&amp;',
	'<': '&lt;',
	'>': '&gt;',
	'"': '&quot;',
	"'": '&#39;',
};

/** 转义要放进文本节点或属性值里的文字。 */
export function escapeXml(text: string): string {
	return text.replace(/[&<>"']/g, (char) => entities[char] as string);
}

/**
 * 图里需要 id 时用它取名。页面上的 id 一律以 ui- 开头，避免与正文标题的锚点相撞；
 * 同样的输入给出同样的 id，同一页里内联多幅图时靠不同的输入区分。
 */
export function uid(...parts: readonly (string | number)[]): string {
	return `ui-${hashSeed(parts.join('\u0000')).toString(36)}`;
}
