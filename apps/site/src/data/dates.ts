/** 全站的日期写法，都按站点时区取年月日。 */
export function dateParts(iso: string, timeZone: string) {
	const map = Object.fromEntries(
		new Intl.DateTimeFormat('en', { timeZone, year: 'numeric', month: 'numeric', day: 'numeric' })
			.formatToParts(new Date(iso))
			.map(({ type, value }) => [type, Number(value)]),
	);
	return { year: map.year as number, month: map.month as number, day: map.day as number };
}

export type DateParts = ReturnType<typeof dateParts>;

/** 「2026 年 12 月 18 日」。 */
export const fullDate = ({ year, month, day }: DateParts) => `${year} 年 ${month} 月 ${day} 日`;

/** 「12 月 18 日」，首页用；同一屏里都是近期的文章，不写年份。 */
export const monthDay = ({ month, day }: DateParts) => `${month} 月 ${day} 日`;

/** 「12.18」，文章页的列表用，年月已经写在旁边。 */
export const dotDate = ({ month, day }: DateParts) =>
	`${String(month).padStart(2, '0')}.${String(day).padStart(2, '0')}`;

const digits = '一二三四五六七八九十';
/** 「十二月」。 */
export const monthName = (month: number) =>
	`${month > 10 ? `十${digits[month - 11]}` : digits[month - 1]}月`;
