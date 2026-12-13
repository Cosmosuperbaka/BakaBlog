/**
 * 全站的日期写法，卡片、短记与文章页共用：生活向写汉字，技术向写数字。都按站点时区取年月日。
 */

const digits = '〇一二三四五六七八九';
/** 逐位写汉字：2026 写作「二〇二六」，年份用。 */
export const han = (value: number) =>
	[...String(value)].map((digit) => digits[Number(digit)]).join('');

function parts(iso: string, timeZone: string) {
	const map = Object.fromEntries(
		new Intl.DateTimeFormat('en', { timeZone, year: 'numeric', month: 'numeric', day: 'numeric' })
			.formatToParts(new Date(iso))
			.map(({ type, value }) => [type, Number(value)]),
	);
	return { year: map.year as number, month: map.month as number, day: map.day as number };
}

/** 一到九十九按旧式读法：八、十二、二十、廿三、三十、卅一。月、日与系列的序号用。 */
export function hanNumber(value: number) {
	if (value < 10) return han(value);
	const tens = Math.floor(value / 10);
	const ones = value % 10;
	const lead =
		tens === 1 ? '十' : tens === 2 && ones ? '廿' : tens === 3 && ones ? '卅' : `${han(tens)}十`;
	return lead + (ones ? han(ones) : '');
}

/** 「十一月廿三日」；带上 year 时是「二〇二六年十一月廿三日」。 */
export function hanDate(iso: string, timeZone: string, year = false) {
	const p = parts(iso, timeZone);
	return `${year ? `${han(p.year)}年` : ''}${hanNumber(p.month)}月${hanNumber(p.day)}日`;
}

/** 「2026-12-08」。 */
export function numDate(iso: string, timeZone: string) {
	const p = parts(iso, timeZone);
	return [p.year, p.month, p.day].map((n) => String(n).padStart(2, '0')).join('-');
}
