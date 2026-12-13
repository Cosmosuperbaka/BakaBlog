/** 卡片与短记上的日期写法：生活向写汉字，技术向写数字。都按站点时区取年月日。 */

const digits = '〇一二三四五六七八九';

function parts(iso: string, timeZone: string) {
	const map = Object.fromEntries(
		new Intl.DateTimeFormat('en', { timeZone, year: 'numeric', month: 'numeric', day: 'numeric' })
			.formatToParts(new Date(iso))
			.map(({ type, value }) => [type, Number(value)]),
	);
	return { year: map.year as number, month: map.month as number, day: map.day as number };
}

/** 一到三十一写成「八」「十二」「二十一」这样的读法。 */
function hanNumber(value: number) {
	const tens = Math.floor(value / 10);
	const ones = value % 10;
	const head = tens === 0 ? '' : tens === 1 ? '十' : `${digits[tens]}十`;
	return head + (ones === 0 && tens > 0 ? '' : (digits[ones] as string));
}

/** 「十二月八日」；带上 year 时是「二〇二六年十二月八日」。 */
export function hanDate(iso: string, timeZone: string, year = false) {
	const p = parts(iso, timeZone);
	const y = year ? `${[...String(p.year)].map((d) => digits[Number(d)]).join('')}年` : '';
	return `${y}${hanNumber(p.month)}月${hanNumber(p.day)}日`;
}

/** 「2026.12.08」。 */
export function numDate(iso: string, timeZone: string) {
	const p = parts(iso, timeZone);
	return [p.year, p.month, p.day].map((n) => String(n).padStart(2, '0')).join('.');
}
