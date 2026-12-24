import { expect, it } from 'vitest';
import {
	amount,
	compare,
	dates,
	duration,
	height,
	labels,
	moment,
	percent,
	posted,
	say,
	span,
	tick,
	ticks,
} from './words.ts';

it.each([
	[0, '0 次'],
	[3, '3 次'],
	[13_647, '13,647 次'],
	[99_999, '99,999 次'],
	[100_000, '10 万次'],
	[152_499, '15.2 万次'],
	[23_456_789, '2,345.7 万次'],
])('%i 写成 %s', (value, text) => {
	expect(say([amount(value, '次')])).toBe(text);
});

it.each([
	[0, '0 秒'],
	[0.4, '0 秒'],
	[59.6, '1 分'],
	[82, '1 分 22 秒'],
	[120, '2 分'],
	[3599.7, '1 小时'],
	[3661, '1 小时 1 分'],
	[10_800, '3 小时'],
])('停留 %f 秒写成 %s', (seconds, text) => {
	expect(say(duration(seconds))).toBe(text);
});

it.each([
	[0, '0%'],
	[0.004, '<1%'],
	[0.005, '1%'],
	[1 / 3, '33%'],
	[0.994, '99%'],
	[0.996, '>99%'],
	[1, '100%'],
])('%f 写成 %s', (share, text) => {
	expect(percent(share)).toBe(text);
});

it.each([
	[4, 0, '前 7 天没有人来'],
	[4, 4, '和前 7 天一样多'],
	[4, 2, '比前 7 天多 2 次'],
	[0, 19, '比前 7 天少 19 次'],
	[60, 19, '比前 7 天多 41 次'],
	[25, 20, '比前 7 天多 25%'],
	[0, 20, '比前 7 天少 100%'],
	[39, 20, '比前 7 天多 95%'],
	[40, 20, '是前 7 天的 2 倍'],
	[2_501, 1_000, '是前 7 天的 2.5 倍'],
	[1_001, 1_000, '和前 7 天差不多'],
	[999, 1_000, '和前 7 天差不多'],
])('%i 对 %i：%s', (now, then, text) => {
	expect(compare(now, then, '前 7 天', '次')).toBe(text);
});

it('日期照字面读，不随浏览器的时区变', () => {
	expect(moment('2026-12-25T08')).toBe('8:00–9:00');
	expect(moment('2026-12-25')).toBe('12月25日 周五');
	expect(moment('2027-01-03')).toBe('1月3日 周日');
	expect(moment('2026-12')).toBe('2026年12月');
	expect(span('2026-12-25', '2026-12-25')).toBe('12月25日 周五');
	expect(span('2026-12-19', '2026-12-25')).toBe('2026年12月19日 — 12月25日');
	expect(span('2026-12-28', '2027-01-03')).toBe('2026年12月28日 — 2027年1月3日');
});

const days = (from: string, count: number) =>
	Array.from({ length: count }, (_, i) => ({
		at: new Date(Date.parse(from) + i * 86_400_000).toISOString().slice(0, 10),
	}));
const months = (year: number, month: number, count: number) =>
	Array.from({ length: count }, (_, i) => ({
		at: new Date(Date.UTC(year, month - 1 + i)).toISOString().slice(0, 7),
	}));
/** 横轴在宽屏、窄屏上各写着什么。 */
function written(...[range, series]: Parameters<typeof labels>) {
	const all = labels(range, series).filter((label) => label !== null);
	const line = (text: string, under: string) => (under ? `${text}/${under}` : text);
	return {
		wide: all.map(({ text, under, again }) => line(text, again ? '' : under)),
		narrow: all.filter(({ minor }) => !minor).map(({ text, under }) => line(text, under)),
	};
}

it('今天不管过了多久都留着整天的格子', () => {
	const axis = labels('today', [{ at: '2026-12-25T00' }]);
	expect(axis).toHaveLength(24);
	expect(written('today', [])).toMatchObject({
		wide: ['0:00', '3:00', '6:00', '9:00', '12:00', '15:00', '18:00', '21:00'],
		narrow: ['0:00', '6:00', '12:00', '18:00'],
	});
});

it('按天的横轴从今天往回数，换月时写月份', () => {
	expect(written('week', days('2026-12-28', 7)).narrow).toEqual([
		'28日/12月',
		'29日',
		'30日',
		'31日',
		'1日/1月',
		'2日',
		'今天',
	]);
	expect(written('month', days('2026-11-26', 30)).wide).toEqual([
		'27日/11月',
		'4日/12月',
		'11日',
		'18日',
		'今天',
	]);
});

it('按月的横轴疏密随长短，每一年都写得出年份', () => {
	expect(written('year', months(2026, 3, 12))).toEqual({
		wide: [
			'3月/2026年',
			...[4, 5, 6, 7, 8, 9, 10, 11, 12].map((month) => `${month}月`),
			'1月/2027年',
			'2月',
		],
		narrow: ['4月/2026年', '7月', '10月', '1月/2027年'],
	});
	expect(written('all', months(2024, 7, 30))).toEqual({
		wide: [
			'7月/2024年',
			'10月',
			'1月/2025年',
			'4月',
			'7月',
			'10月',
			'1月/2026年',
			'4月',
			'7月',
			'10月',
		],
		narrow: ['7月/2024年', '1月/2025年', '7月', '1月/2026年', '7月'],
	});
	expect(written('all', months(2026, 12, 1)).narrow).toEqual(['12月/2026年']);
	for (const count of [1, 12, 40, 100, 200, 400]) {
		const { wide, narrow } = written('all', months(2026, 1, count));
		expect(wide.length).toBeLessThanOrEqual(17);
		expect(narrow.length).toBeLessThanOrEqual(6);
		expect(narrow.length).toBeGreaterThan(0);
	}
	expect(written('all', months(2026, 1, 240)).narrow).toEqual(
		[2028, 2032, 2036, 2040, 2044].map((year) => `1月/${year}年`),
	);
});

it.each([
	[1, [1]],
	[2, [1, 2]],
	[3, [1, 2, 3]],
	[5, [2, 4]],
	[7, [2, 4, 6]],
	[10, [5, 10]],
	[101, [50, 100]],
	[397, [100, 200, 300]],
	[52_274, [20_000, 40_000]],
])('最高 %i 时纵轴写 %j', (max, marks) => {
	expect(ticks(max)).toEqual(marks);
});

it('刻度总有一到四条，都是整数，不越过最高的那根', () => {
	expect(ticks(0)).toEqual([]);
	for (let max = 1; max < 3000; max++) {
		const marks = ticks(max);
		expect(marks.length).toBeGreaterThan(0);
		expect(marks.length).toBeLessThanOrEqual(4);
		expect(marks.every(Number.isInteger)).toBe(true);
		expect(marks.at(-1)).toBeLessThanOrEqual(max);
	}
});

it('同一根轴上只有一种写法', () => {
	expect([5_000, 10_000].map((mark) => tick(mark, 12_000))).toEqual(['0.5 万', '1 万']);
	expect(tick(5_000, 9_999)).toBe('5,000');
});

it('来过人的格子总看得见，没人来的没有柱子', () => {
	expect(height(0, 10_000)).toBe(0);
	expect(height(1, 10_000)).toBeGreaterThan(0.01);
	expect(height(5_000, 10_000)).toBe(0.5);
});

it('几个日子连着写，多了只写头一个', () => {
	expect(dates(['2026-12-05'])).toBe('12月5日');
	expect(dates(['2026-11-30', '2026-12-01', '2026-12-02'])).toBe('11月30日、12月1日、12月2日');
	expect(dates(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'])).toBe('12月1日等 4 天');
});

it.each([
	[[], ''],
	[['看海'], '发布《看海》'],
	[['看海', '还书日', '山间'], '发布 3 篇：《看海》《还书日》《山间》'],
])('发了 %j 写成 %s', (titles, text) => {
	expect(posted(titles)).toBe(text);
});
