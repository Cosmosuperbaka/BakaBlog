import { describe, expect, it } from 'vitest';
import { referencedMediaIds } from './media.ts';

describe('正文里的媒体引用', () => {
	it('行内图片、链接、引用式定义与 HTML 属性都算', () => {
		const body = [
			'![海](/media/a1/sea.jpg#wide "图注")与[原图](/media/b2/raw.png)',
			'![山][山]',
			'',
			'[山]:/media/c3/hill.jpg',
			'[湖]: /media/d4/lake.jpg "标题"',
			'<img src="/media/e5/x.webp">',
			'![带空格](</media/f6/a b.jpg>)',
		].join('\n');
		expect(referencedMediaIds(body)).toEqual(['a1', 'b2', 'c3', 'd4', 'e5', 'f6']);
	});

	it('站外地址里的 /media/ 不算', () => {
		const body = [
			'![图](https://example.com/media/zz/a.png)',
			'[文件](//cdn.example.com/media/zz/a.png)',
			'file:/media/zz/a.png 与 example.com/media/zz/a.png',
		].join('\n');
		expect(referencedMediaIds(body)).toEqual([]);
	});

	it('字符引用与反斜杠转义写出来的地址也算', () => {
		const body = [
			'![甲](&#47;media/a1/x.png)',
			'![乙](&#x2F;media&sol;b2&#47;x.png)',
			'![丙](\\/media\\/c3/x.png)',
			'![丁](/&#109;edia/d4/x.png)',
			'[戊]: &sol;media/e5_&lowbar;/x.png',
		].join('\n');
		expect(referencedMediaIds(body)).toEqual(['a1', 'b2', 'c3', 'd4', 'e5__']);
	});

	it('同一张图出现几次就返回几次', () => {
		expect(referencedMediaIds('/media/a1/x.png /media/a1/x.png')).toEqual(['a1', 'a1']);
	});
});
