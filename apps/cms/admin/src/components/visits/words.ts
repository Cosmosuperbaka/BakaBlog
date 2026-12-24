import type { VisitRange } from '@bakablog/contract';

export const ranges: { key: VisitRange; label: string }[] = [
	{ key: 'today', label: '今天' },
	{ key: 'week', label: '近 7 天' },
	{ key: 'month', label: '近 30 天' },
	{ key: 'year', label: '近一年' },
	{ key: 'all', label: '全部' },
];
/** 拿来比的那一段怎么称呼。今天只比到同一个钟点；「全部」没有前一段。 */
export const earlier: Record<Exclude<VisitRange, 'all'>, string> = {
	today: '昨天这时候',
	week: '前 7 天',
	month: '前 30 天',
	year: '前一年',
};

/** 数字与它的单位，大数字里两者字体不同，所以分开给。 */
export interface Part {
	value: string;
	unit: string;
}
export const say = (parts: Part[]) => parts.map(({ value, unit }) => `${value} ${unit}`).join(' ');

export const number = (value: number) => value.toLocaleString('zh-CN');

/** 上了十万就按万写：再长，手机上一格放不下，也没人逐位读。 */
export const amount = (value: number, unit: string): Part =>
	value < 100_000
		? { value: number(value), unit }
		: { value: number(Math.round(value / 1000) / 10), unit: `万${unit}` };

/** 停留多久。满了一小时就不说秒。 */
export function duration(seconds: number): Part[] {
	const minutes = Math.floor(Math.round(seconds) / 60);
	const parts =
		minutes < 60
			? ([
					[minutes, '分'],
					[Math.round(seconds) % 60, '秒'],
				] as const)
			: ([
					[Math.floor(minutes / 60), '小时'],
					[minutes % 60, '分'],
				] as const);
	const kept = parts.filter(([value]) => value);
	return (kept.length ? kept : [[0, '秒'] as const]).map(([value, unit]) => ({
		value: String(value),
		unit,
	}));
}

/** 几成，写成百分数。有一点就不写成 0%，差一点也不写成 100%。 */
export function percent(share: number) {
	const value = Math.round(share * 100);
	if (share > 0 && value === 0) return '<1%';
	if (share < 1 && value === 100) return '>99%';
	return `${value}%`;
}

/**
 * 和前一段比一句。前一段不到二十的只说差几次：两次变四次写成多 100%，听着像出了大事。
 */
export function compare(now: number, then: number, past: string, unit: string) {
	if (now === then) return `和${past}一样多`;
	if (!then) return `${past}没有人来`;
	const more = now > then ? '多' : '少';
	const gap = Math.abs(now - then);
	if (then < 20) return `比${past}${more} ${number(gap)} ${unit}`;
	const ratio = now / then;
	if (ratio >= 2) return `是${past}的 ${number(Math.round(ratio * 10) / 10)} 倍`;
	const share = Math.round((gap / then) * 100);
	return share ? `比${past}${more} ${share}%` : `和${past}差不多`;
}

/** 报表里的日期已经按站点时区算好，这里只照字面拆开，不再经过浏览器的时区。 */
const split = (at: string) =>
	at.split(/[-T]/).map(Number) as [year: number, month: number, day?: number, hour?: number];

/** 走势里的一格是什么时候：钟点、哪一天，或者哪个月。 */
export function moment(at: string) {
	const [year, month, day, hour] = split(at);
	if (day === undefined) return `${year}年${month}月`;
	if (hour !== undefined) return `${hour}:00–${hour + 1}:00`;
	const week = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
	return `${month}月${day}日 周${'日一二三四五六'[week]}`;
}

/** 起止日期。同一年里只写一遍年份。 */
export function span(from: string, to: string) {
	if (from === to) return moment(to);
	const [year, month, day] = split(to);
	const [first, firstMonth, firstDay] = split(from);
	const end = `${month}月${day}日`;
	return `${first}年${firstMonth}月${firstDay}日 — ${first === year ? end : `${year}年${end}`}`;
}

/** 几个日子，多了只写头一个。 */
export function dates(list: string[]) {
	const names = list.map((day) => {
		const [, month, date] = split(day);
		return `${month}月${date}日`;
	});
	return names.length > 3 ? `${names[0]}等 ${names.length} 天` : names.join('、');
}

/** 那时发布了哪几篇，没有就是空的。 */
export function posted(titles: string[]) {
	const list = titles.map((title) => `《${title}》`).join('');
	return titles.length > 1 ? `发布 ${titles.length} 篇：${list}` : list && `发布${list}`;
}

export interface Label {
	text: string;
	/** 写在下面一行的月份或年份，只在开头和换了的时候写。 */
	under: string;
	/** 窄屏上放不下，不显示。 */
	minor: boolean;
	/** 宽屏上前面已经写过这一年，可窄屏上写着它的那格不显示，只在窄屏补写。 */
	again: boolean;
}
/** 按月排时隔几个月写一个，后一个总是前一个的倍数，窄屏才能在宽屏的里面挑。 */
const monthSteps = [1, 3, 6, 12, 24, 48, 96];
const monthStep = (count: number, room: number) =>
	monthSteps.find((step) => count / step <= room) ?? 96;

/** 横轴上写哪几格：钟点隔三小时，30 天从今天往回每七天，按月时总有一月。今天还没过完，写明是今天。 */
export function labels(range: VisitRange, series: { at: string }[]): (Label | null)[] {
	if (range === 'today')
		return Array.from({ length: 24 }, (_, hour) =>
			hour % 3 ? null : { text: `${hour}:00`, under: '', minor: hour % 6 !== 0, again: false },
		);
	const wide = monthStep(series.length, 16);
	// 手机上一行写得下五个年份，再多就挨到一起了。
	const narrow = monthStep(series.length, 5);
	/** 宽屏、窄屏上最近一次写的是哪年哪月。 */
	let onWide = '';
	let onNarrow = '';
	function label(text: string, under: string, minor: boolean): Label {
		const first = under !== onWide;
		const again = !first && !minor && under !== onNarrow;
		onWide = under;
		if (!minor) onNarrow = under;
		return { text, under: first || again ? under : '', minor, again };
	}
	return series.map(({ at }, index) => {
		const [year, month, day] = split(at);
		if (day === undefined) {
			const count = year * 12 + month - 1;
			return count % wide ? null : label(`${month}月`, `${year}年`, count % narrow !== 0);
		}
		const ago = series.length - 1 - index;
		if (range === 'month' && ago % 7) return null;
		return label(ago ? `${day}日` : '今天', `${month}月`, false);
	});
}

/** 纵轴的刻度，一到四条，取 1、2、5 的整倍数，不超过最高的那根：图的顶端就是它，不留空。 */
export function ticks(max: number) {
	const least = max / 4;
	const unit = 10 ** Math.floor(Math.log10(Math.max(least, 1)));
	const step = [1, 2, 5, 10].map((n) => n * unit).find((n) => n >= least) ?? unit;
	return Array.from({ length: Math.floor(max / step) }, (_, i) => step * (i + 1));
}
/** 同一根轴上只用一种写法：最高的到了一万，就都按万写。 */
export const tick = (value: number, max: number) =>
	max < 10_000 ? number(value) : `${number(value / 10_000)} 万`;

/** 柱子有多高，占到几成。来过人就看得见，不管旁边的有多高。 */
export const height = (value: number, max: number) => value && Math.max(value / max, 0.012);
