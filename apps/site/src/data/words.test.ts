import { createHyphenator } from 'paizi';
import { expect, it } from 'vitest';
import { hyphenated, phrased } from './words.ts';

it('短文字只在词界留折行点，去掉它们就是转义过的原文', () => {
	// 介词跟着后面的词，不单独留在行尾。
	expect(phrased('给博客写一个排版引擎')).toBe('给博客<wbr>写<wbr>一个<wbr>排版<wbr>引擎');
	const text = '用 <wbr> 写 A&B，再看“结果”。';
	expect(phrased(text).replaceAll('<wbr>', '')).toBe('用 &lt;wbr&gt; 写 A&amp;B，再看“结果”。');
	// 标点跟着前面的词，开引号跟着后面的词。
	expect(phrased(text)).not.toMatch(/<wbr>[，。”]|“<wbr>/u);
});

it('断词词表能原样还给断词器，缩写与标识符不收', () => {
	const list = hyphenated(
		'Typography 与 internationalization，NASA、createHyphenator、the、re-export。',
	);
	expect(list.split(' ')).toEqual(['ty-pog-ra-phy', 'in-ter-na-tion-al-iza-tion']);
	const hyphenate = createHyphenator({ patterns: '', exceptions: list });
	expect(hyphenate('Typography')).toEqual([2, 5, 7]);
	expect(hyphenate('paragraph')).toEqual([]);
});
