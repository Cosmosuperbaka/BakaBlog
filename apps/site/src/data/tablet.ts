import { textUnits } from './text.ts';

/*
 * 友链花笺的尺寸在构建时估好：竖排的字在浏览器里量不出自然宽度，只能按字数先算。
 * 这里的长度都以 rem 计，和 friends.astro 里花笺的高、内边距、字号、行高一一对应，改一处要一起改。
 */

/** 名字的四档字号：[字号, 字距]，字越多越小。 */
const nameSizes = {
	l: [2.25, 0.25],
	m: [1.75, 0.12],
	s: [1.375, 0.1],
	xs: [1, 0.05],
} as const;
export type NameSize = keyof typeof nameSizes;

/** 中段竖排一行能写多长：桌面与手机的笺高不同，取短的那个。介绍上面还空着一段。 */
const column = 11.9;
const descColumn = 10.4;
const nameLeading = 1.15;
/** 介绍：字号 0.875、字距 0.1em、行高 1.7。 */
const descAdvance = 0.875 * 1.1;
const descLine = 0.875 * 1.7;
/** 桌面笺宽的上下限、两侧内边距与名字和介绍之间的空；手机上笺宽是半屏，内容区约 8.9。 */
const wide = { min: 11.5, max: 17, padding: 2, gap: 0.75 };
const narrow = { inner: 8.9, gap: 0.5 };

const columns = (units: number, length: number, advance: number) =>
	units === 0 ? 0 : Math.ceil(units / Math.max(1, Math.floor(length / advance)));

export interface TabletLayout {
	name: NameSize;
	/** 桌面上笺的宽。 */
	width: number;
	/** 介绍放不下、末尾要渐隐的地方：none 都放得下，narrow 只有手机放不下，both 都放不下。 */
	fade: 'none' | 'narrow' | 'both';
}

export function tabletLayout(name: string, description: string): TabletLayout {
	const nameUnits = textUnits(name);
	const size: NameSize = nameUnits <= 4 ? 'l' : nameUnits <= 6 ? 'm' : nameUnits <= 14 ? 's' : 'xs';
	const [fontSize, tracking] = nameSizes[size];
	const nameWidth = columns(nameUnits, column, fontSize * (1 + tracking)) * fontSize * nameLeading;
	const descUnits = textUnits(description);
	const descWide = columns(descUnits, descColumn, descAdvance) * descLine;
	const need = wide.padding + nameWidth + (descUnits ? wide.gap + descWide : 0);
	const width = Math.min(wide.max, Math.max(wide.min, Math.ceil(need * 4) / 4));
	const narrowFits = !descUnits || nameWidth + narrow.gap + descWide <= narrow.inner;
	const fade = need > wide.max ? 'both' : narrowFits ? 'none' : 'narrow';
	return { name: size, width, fade };
}
