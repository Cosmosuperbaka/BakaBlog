import { describe, expect, it } from 'vitest';
import { approach, lineToOffset, normalizeAnchors, offsetToLine } from './sync';

describe('锚点整理', () => {
	it('补上首尾端点，按行号排好', () => {
		const anchors = normalizeAnchors(
			[
				{ line: 5, top: 200 },
				{ line: 3, top: 100 },
			],
			10,
			800,
		);
		expect(anchors).toEqual([
			{ line: 1, top: 0 },
			{ line: 3, top: 100 },
			{ line: 5, top: 200 },
			{ line: 11, top: 800 },
		]);
	});

	it('同一行只留最上面的一个', () => {
		const anchors = normalizeAnchors(
			[
				{ line: 3, top: 140 },
				{ line: 3, top: 100 },
			],
			3,
			300,
		);
		expect(anchors[1]).toEqual({ line: 3, top: 100 });
	});

	it('集中排在文末的脚注这类离群锚点被丢掉，不挡住后面的正常锚点', () => {
		const raw = [
			{ line: 2, top: 50 },
			{ line: 4, top: 5000 }, // 脚注定义写在第 4 行，排版在文末
			{ line: 6, top: 150 },
			{ line: 8, top: 250 },
			{ line: 10, top: 350 },
		];
		const lines = normalizeAnchors(raw, 12, 5200).map((a) => a.line);
		expect(lines).toEqual([1, 2, 6, 8, 10, 13]);
	});

	it('第一行总是对齐到顶端，不受预览上边距影响', () => {
		const anchors = normalizeAnchors([{ line: 1, top: 24 }], 1, 100);
		expect(anchors).toEqual([
			{ line: 1, top: 0 },
			{ line: 2, top: 100 },
		]);
	});

	it('结果的行号与高度都单调', () => {
		const raw = Array.from({ length: 50 }, (_, i) => ({
			line: ((i * 7) % 50) + 1,
			top: ((i * 13) % 50) * 10,
		}));
		const anchors = normalizeAnchors(raw, 60, 1000);
		for (let i = 1; i < anchors.length; i++) {
			expect((anchors[i] as { line: number }).line).toBeGreaterThan(
				(anchors[i - 1] as { line: number }).line,
			);
			expect((anchors[i] as { top: number }).top).toBeGreaterThanOrEqual(
				(anchors[i - 1] as { top: number }).top,
			);
		}
	});
});

describe('行号与高度互换', () => {
	const anchors = normalizeAnchors(
		[
			{ line: 3, top: 100 },
			{ line: 7, top: 300 },
		],
		10,
		600,
	);

	it('锚点之间按比例插值', () => {
		expect(lineToOffset(anchors, 3)).toBe(100);
		expect(lineToOffset(anchors, 5)).toBe(200);
		expect(lineToOffset(anchors, 2)).toBe(50);
		expect(lineToOffset(anchors, 9)).toBe(450);
	});

	it('超出范围时贴着两端', () => {
		expect(lineToOffset(anchors, 0)).toBe(0);
		expect(lineToOffset(anchors, 99)).toBe(600);
		expect(offsetToLine(anchors, -10)).toBe(1);
		expect(offsetToLine(anchors, 9999)).toBe(11);
	});

	it('两个方向互为反函数', () => {
		for (const line of [1, 2.5, 3, 4.2, 6.9, 8, 10.5]) {
			expect(offsetToLine(anchors, lineToOffset(anchors, line))).toBeCloseTo(line, 6);
		}
	});

	it('几个块挤在同一高度时不除以零', () => {
		const flat = normalizeAnchors(
			[
				{ line: 2, top: 100 },
				{ line: 4, top: 100 },
			],
			5,
			200,
		);
		expect(Number.isFinite(offsetToLine(flat, 100))).toBe(true);
	});
});

describe('跟随动画', () => {
	it('每帧靠近一段，足够近时落到目标', () => {
		expect(approach(0, 100)).toBeCloseTo(35);
		expect(approach(99.8, 100)).toBe(100);
		expect(approach(100, 0, 0.5)).toBe(50);
	});
});
