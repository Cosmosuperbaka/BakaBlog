// 站点面向中文读者，日期统一按东八区解释，避免构建机时区不同导致日期差一天。
const zone = 'Asia/Shanghai';

function parts(iso: string): { year: number; month: number; day: number } {
	const formatted = new Intl.DateTimeFormat('en-CA', {
		timeZone: zone,
		year: 'numeric',
		month: 'numeric',
		day: 'numeric',
	}).formatToParts(new Date(iso));
	const pick = (type: string) => Number(formatted.find((part) => part.type === type)?.value);
	return { year: pick('year'), month: pick('month'), day: pick('day') };
}

const digits = '〇一二三四五六七八九';

/** 1 到 99 的汉字读法，如 12 → 十二，21 → 二十一。 */
function hanNumber(value: number): string {
	const tens = Math.floor(value / 10);
	const ones = value % 10;
	const head = tens === 0 ? '' : tens === 1 ? '十' : `${digits[tens]}十`;
	return head + (ones === 0 && tens > 0 ? '' : digits[ones]);
}

/** 年份逐位读，如 2026 → 二〇二六。 */
export function hanYear(year: number): string {
	return [...String(year)].map((digit) => digits[Number(digit)]).join('');
}

/** 生活向文章用的汉字日期：二〇二六年十二月六日。 */
export function hanDate(iso: string): string {
	const { year, month, day } = parts(iso);
	return `${hanYear(year)}年${hanNumber(month)}月${hanNumber(day)}日`;
}

/** 目录里用的短日期：十二月六日。 */
export function hanMonthDay(iso: string): string {
	const { month, day } = parts(iso);
	return `${hanNumber(month)}月${hanNumber(day)}日`;
}

/** 技术向文章用的数字日期：2026-12-06。 */
export function isoDate(iso: string): string {
	const { year, month, day } = parts(iso);
	return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function yearOf(iso: string): number {
	return parts(iso).year;
}
