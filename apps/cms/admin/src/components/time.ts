/**
 * 界面上的时间写法，全界面共用：一小时内说「几分钟前」，今天、昨天说钟点，
 * 今年内说月日，更早带上年份。now 可注入，便于测试。
 */
export function when(iso: string, now = new Date()) {
	const date = new Date(iso);
	const minutes = Math.round((now.getTime() - date.getTime()) / 60000);
	if (minutes < 1) return '刚刚';
	if (minutes < 60) return `${minutes} 分钟前`;
	const clock = `${date.getHours()}:${String(date.getMinutes()).padStart(2, '0')}`;
	const day = (value: Date) =>
		new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
	const days = Math.round((day(now) - day(date)) / 86400000);
	if (days === 0) return `今天 ${clock}`;
	if (days === 1) return `昨天 ${clock}`;
	const monthDay = `${date.getMonth() + 1}月${date.getDate()}日`;
	return date.getFullYear() === now.getFullYear() ? monthDay : `${date.getFullYear()}年${monthDay}`;
}

/** 完整的本地时间，放在 title 或 <time> 的悬停提示里。 */
export function fullTime(iso: string) {
	return new Date(iso).toLocaleString('zh-CN', { hour12: false });
}

const two = (value: number) => String(value).padStart(2, '0');

/** 表格里要对齐的时刻：`12-18 21:40`，不是今年的写成 `2025-12-18`。 */
export function stamp(iso: string, now = new Date()) {
	const date = new Date(iso);
	const day = `${two(date.getMonth() + 1)}-${two(date.getDate())}`;
	return date.getFullYear() === now.getFullYear()
		? `${day} ${two(date.getHours())}:${two(date.getMinutes())}`
		: `${date.getFullYear()}-${day}`;
}

/** 字节数换成人读的大小。 */
export function bytes(value: number) {
	if (value < 1024) return `${value} B`;
	const units = ['KB', 'MB', 'GB'];
	let size = value / 1024;
	let unit = 0;
	while (size >= 1024 && unit < units.length - 1) {
		size /= 1024;
		unit++;
	}
	return `${size < 10 ? size.toFixed(1) : Math.round(size)} ${units[unit]}`;
}
