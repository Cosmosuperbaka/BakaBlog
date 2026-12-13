import { drawnMonths, type Flora, type FloraOptions, flora } from '@bakablog/design/flora';

/** 月令：首页、花历与文章题头上写的月份名，全站只用这一套。 */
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

/**
 * 十二花神还有几个月份没画完：没画的月份先借最近一个已画月份的花，同样远时借前一个月，
 * 季节不至于倒退；跨年回绕。全站只在这里处理缺月，补齐以后 drawnMonths 自然包含它。
 */
export function blossomMonth(month: number, drawn: ReadonlySet<number> = drawnMonths) {
	if (!drawn.size) throw new Error('设计包里一种花都还没有画法');
	for (let distance = 0; distance < 12; distance++) {
		for (const candidate of [month - distance, month + distance]) {
			const wrapped = ((candidate - 1 + 12) % 12) + 1;
			if (drawn.has(wrapped)) return wrapped;
		}
	}
	throw new Error(`找不到 ${month} 月可借的花`);
}

/** 按文章的月份与标题画一枝花；月份缺画法时按 blossomMonth 借花。 */
export function drawFlower(options: FloraOptions): Flora {
	return flora({ ...options, month: blossomMonth(options.month) });
}
