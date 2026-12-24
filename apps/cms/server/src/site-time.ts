const dayLength = 86_400_000;

/** 站点时区里是哪一天（从 1970-01-01 数起的第几天）、几点，以及离下一天还有多少毫秒。 */
export function siteTime(time: Date, timeZone: string) {
	const part = Object.fromEntries(
		new Intl.DateTimeFormat('en', {
			timeZone,
			hourCycle: 'h23',
			year: 'numeric',
			month: 'numeric',
			day: 'numeric',
			hour: 'numeric',
			minute: 'numeric',
			second: 'numeric',
		})
			.formatToParts(time)
			.map(({ type, value }) => [type, Number(value)]),
	) as Record<'year' | 'month' | 'day' | 'hour' | 'minute' | 'second', number>;
	const local = Date.UTC(part.year, part.month - 1, part.day, part.hour, part.minute, part.second);
	const day = Math.floor(local / dayLength);
	return { day, hour: part.hour, left: (day + 1) * dayLength - local };
}

/** 第几天写成 2026-12-25。 */
export const isoDay = (day: number) => new Date(day * dayLength).toISOString().slice(0, 10);

/** 往前数几个月，那个月的 1 号是第几天。 */
export function monthStart(day: number, monthsAgo: number) {
	const date = new Date(day * dayLength);
	return Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - monthsAgo, 1) / dayLength;
}
