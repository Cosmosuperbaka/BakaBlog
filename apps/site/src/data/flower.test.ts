import { drawnMonths, flora, species } from '@bakablog/design/flora';
import { describe, expect, it } from 'vitest';
import { monthNames } from './flower.ts';

describe('十二花神', () => {
	it('十二个月都有画法，每种取景都画得出来', () => {
		expect([...drawnMonths].sort((a, b) => a - b)).toEqual(
			Array.from({ length: 12 }, (_, index) => index + 1),
		);
		for (let month = 1; month <= 12; month++) {
			for (const format of ['spray', 'sprig', 'bloom'] as const) {
				const { name, svg } = flora({ month, seed: '试', format });
				expect(name).toBe(species[month - 1]?.name);
				expect(svg).toContain('<svg');
			}
		}
	});

	it('同样的输入画出同样的花', () => {
		const a = flora({ month: 12, seed: '冬至', format: 'sprig' });
		const b = flora({ month: 12, seed: '冬至', format: 'sprig' });
		expect(a.svg).toBe(b.svg);
	});

	it('月令十二个', () => {
		expect(monthNames).toHaveLength(12);
	});
});
