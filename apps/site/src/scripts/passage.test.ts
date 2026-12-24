import { expect, it } from 'vitest';
import { bodyOf, matcher, passage, pieces } from './passage.ts';

const show = (text: string, ...words: string[]) =>
	passage(text, matcher(words))
		.map(({ text, hit }) => (hit ? `[${text}]` : text))
		.join('');

it('索引里的正文去掉题名、补的句点与多余的空格', () => {
	expect(
		bodyOf('渡口的风. 船靠岸时，她取下我的帽子。 这是今天的第三顶。 #海. #Node.js.', '渡口的风'),
	).toBe('船靠岸时，她取下我的帽子。这是今天的第三顶。 #海 #Node.js');
	expect(bodyOf('备份. 准备. 把索引放进同一个库\u200b', '备份')).toBe('准备，把索引放进同一个库');
	expect(bodyOf('Notes. First step. Then 1.5 cups. 完', 'Notes')).toBe(
		'First step. Then 1.5 cups，完',
	);
	expect(bodyOf('没有题名的一段.', '别的题名')).toBe('没有题名的一段');
});

it('不分大小写，中西文之间空不空格都算；全是西文的要整个词对上', () => {
	const find = (text: string, ...words: string[]) =>
		pieces(text, matcher(words))
			.filter(({ hit }) => hit)
			.map(({ text }) => text);
	expect(find('用 SQLite 存，用sqlite存', '用sqlite')).toEqual(['用 SQLite', '用sqlite']);
	expect(find('start an art, ART!', 'art')).toEqual(['art', 'ART']);
	expect(find('用C++写，a.b 不是 acb', 'c++', 'a.b')).toEqual(['C++', 'a.b']);
	expect(find('没有要找的词', ' ')).toEqual([]);
});

it('短的整段放下；只在题名里命中时取开头', () => {
	const text = '船靠岸时，她取下我的帽子。这是今天的第三顶。 #海 #出门';
	expect(show(text, '海')).toBe('船靠岸时，她取下我的帽子。这是今天的第三顶。 #[海] #出门');
	expect(show(text, '没有')).toBe(text);
	const long =
		'海边的风从江面上吹过来，带着一点潮湿的气味，岸边的灯一盏一盏亮起，她取下我的帽子。这是今天的第三顶。 #出门';
	expect(show(long, '出门')).toBe(long.replace('出门', '[出门]'));
});

const filler = '风从江面上吹过来，带着一点潮湿的气味，岸边的灯一盏一盏亮起，远处的货船鸣了一声笛';

it('两头落在句子边上就不加省略号', () => {
	const text = `${filler}。${filler}。海不记事。昨天的浪和今天的浪，对它来说都一样。${filler}。${filler}。`;
	expect(show(text, '浪')).toBe(`海不记事。昨天的[浪]和今天的[浪]，对它来说都一样。${filler}。`);
});

it('句子太长时从分句断开，两头用省略号，不留半截标点', () => {
	const text = `${filler}，${filler}，灯塔也亮了，${filler}，${filler}，${filler}`;
	const shown = show(text, '灯塔');
	expect(shown).toMatch(/^…岸边的灯一盏一盏亮起，远处的货船鸣了一声笛，\[灯塔\]也亮了，/u);
	expect(shown).toMatch(/\p{Script=Han}…$/u);
	expect(shown.length).toBeLessThan(100);
});

it('没有标点可断时不切开西文单词', () => {
	const text = `${'supercalifragilistic '.repeat(8)}needle ${'expialidocious '.repeat(12)}`.trim();
	expect(show(text, 'needle')).toBe(
		`…supercalifragilistic [needle] ${'expialidocious '.repeat(4).trim()}…`,
	);
});

it('几个词都要找时，取装得下最多种词的那一处', () => {
	const text = `排版很难。${filler}。${filler}。${filler}。这个排版引擎不一样。${filler}。`;
	expect(show(text, '排版', '引擎')).toContain('这个[排版][引擎]不一样。');
});
