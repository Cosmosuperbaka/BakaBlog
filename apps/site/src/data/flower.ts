import { type Flora, type FloraOptions, flora, species } from '@bakablog/design/flora';

/** 月令：首页与题签上写的月份名。 */
export const monthNames = [
	'正月',
	'杏月',
	'桃月',
	'槐月',
	'榴月',
	'荷月',
	'兰月',
	'桂月',
	'菊月',
	'阳月',
	'冬月',
	'腊月',
] as const;

function canDraw(month: number) {
	try {
		flora({ month, seed: '', format: 'bloom' });
		return true;
	} catch (error) {
		if (error instanceof Error && error.message.includes('还没有画法')) return false;
		throw error;
	}
}

const drawable = species.map(({ month }) => month).filter(canDraw);

/**
 * 十二花神还有几个月份没画完：没画的月份先借最近一个已画月份的花（同样近时借前一个月）。
 * 全站只在这里处理，补齐以后自然不再借。
 */
export function blossomMonth(month: number) {
	if (drawable.includes(month)) return month;
	const gap = (other: number) => {
		const d = Math.abs(other - month);
		return Math.min(d, 12 - d);
	};
	const nearest = drawable.toSorted(
		(a, b) => gap(a) - gap(b) || ((month - a + 12) % 12) - ((month - b + 12) % 12),
	)[0];
	if (nearest === undefined) throw new Error('设计包里一种花都还没有画法');
	return nearest;
}

/** 按文章的月份与标题画一枝花；月份缺画法时按 blossomMonth 借花。 */
export function drawFlower(options: FloraOptions): Flora {
	return flora({ ...options, month: blossomMonth(options.month) });
}
