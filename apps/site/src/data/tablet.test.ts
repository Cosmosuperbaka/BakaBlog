import { expect, it } from 'vitest';
import { tabletLayout } from './tablet.ts';

const repeat = (text: string, length: number) => text.repeat(length).slice(0, length);

it('短名字用大字，花笺保持最窄', () => {
	expect(tabletLayout('麦田', '记下阳台上长出来的东西。')).toEqual({
		name: 'l',
		width: 11.5,
		fade: 'none',
	});
});

it('名字越长字越小', () => {
	expect(tabletLayout('麦田小站', '').name).toBe('l');
	expect(tabletLayout('麦田小站的后', '').name).toBe('m');
	expect(tabletLayout('Hello World Blog', '').name).toBe('s');
	expect(tabletLayout(repeat('麦田', 40), '').name).toBe('xs');
});

it('介绍长了笺先变宽，宽到头才渐隐', () => {
	const mid = tabletLayout('南风', repeat('拍船也拍等船的人', 60));
	expect(mid.width).toBeGreaterThan(11.5);
	expect(mid.width).toBeLessThanOrEqual(17);
	expect(mid.fade).toBe('narrow');
	expect(tabletLayout('南风', repeat('拍船也拍等船的人', 120))).toMatchObject({
		width: 17,
		fade: 'both',
	});
});
