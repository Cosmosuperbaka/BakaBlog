import { describe, expect, it } from 'vitest';
import { measureText } from './stats.ts';

describe('字数统计', () => {
	it('汉字按字计，西文与数字按词计', () => {
		expect(measureText('浪高 2.5 米，用了八年的 X100。').words).toBe(10);
	});

	it('不计代码、公式、链接地址与标签', () => {
		const body = [
			'正文`inline code`一句。',
			'```ts',
			'const ignored = true;',
			'```',
			'$$',
			'a^2 + b^2 = c^2',
			'$$',
			'看[这里](https://example.com/very/long/path)，价格是 $x$ 元<br>。',
		].join('\n');
		expect(measureText(body).words).toBe('正文一句看这里价格是元'.length);
	});

	it('没有闭合的围栏一直算到文末', () => {
		expect(measureText('前文\n```\n代码里的字\n还是代码').words).toBe(2);
	});

	it('数出图片，替代文字算进字数', () => {
		const stats = measureText('![海边](/media/a/b.jpg "满潮")\n\n![](/media/a/c.jpg)');
		expect(stats.images).toBe(2);
		expect(stats.words).toBe(2);
	});

	it('阅读时间至少一分钟', () => {
		expect(measureText('短').readingMinutes).toBe(1);
		expect(measureText('字'.repeat(2000)).readingMinutes).toBe(5);
	});
});
