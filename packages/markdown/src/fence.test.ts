import { bundledLanguagesInfo } from 'shiki/langs';
import { describe, expect, it } from 'vitest';
import { readFence } from './fence.ts';
import { languageName, languageOf, languages } from './languages.ts';

describe('围栏开头那一行', () => {
	const read = (info: string) => {
		const { mark, ...fence } = readFence(`\`\`\`${info}\nx\n\`\`\``);
		expect(mark).toBe('```');
		return Object.fromEntries(Object.entries(fence).filter(([, value]) => value));
	};

	it('语言、文件名与要强调的行', () => {
		expect(read('')).toEqual({});
		expect(read(' ts title="src/x.ts" {2,4-6}')).toEqual({
			lang: 'ts',
			title: 'src/x.ts',
			lines: '2,4-6',
		});
		expect(read('{2} title="只有 文件名"')).toEqual({ title: '只有 文件名', lines: '2' });
		expect(read('c\\+\\+ {1} {3 - 4}')).toEqual({ lang: 'c++', lines: '1,3 - 4' });
	});

	it('大括号可以紧跟着写，文件名的引号可以是单引号，也可以不写', () => {
		expect(read('ts{1}')).toEqual({ lang: 'ts', lines: '1' });
		expect(read('ts{1}title=\'a "b".ts\'')).toEqual({ lang: 'ts', title: 'a "b".ts', lines: '1' });
		expect(read('ts title=a.ts{1}')).toEqual({ lang: 'ts', title: 'a.ts', lines: '1' });
	});

	it('文件名里的转义与字符引用照 Markdown 的规矩还原', () => {
		expect(read('ts title="a\\"b\\\\c &amp; &copy; &nope;"').title).toBe('a"b\\c & © &nope;');
		expect(read('ts title="\0"').title).toBe('\uFFFD');
	});

	it('认不出来的部分另外给出', () => {
		expect(read('ts filename="a b.ts" {1} copy')).toEqual({
			lang: 'ts',
			lines: '1',
			rest: 'filename="a b.ts"   copy',
		});
		expect(read('ts title="少了一半')).toEqual({ lang: 'ts', rest: 'title="少了一半' });
		expect(read('ts data-title="a.ts"')).toEqual({ lang: 'ts', rest: 'data-title="a.ts"' });
		expect(read('{.python .numberLines}')).toEqual({ rest: '{.python .numberLines}' });
	});

	it('缩进写的代码块没有围栏', () => {
		expect(readFence('    ```js\n    x')).toEqual({
			mark: '',
			lang: '',
			title: '',
			lines: '',
			rest: '',
		});
	});
});

describe('语言', () => {
	it('着色库认的别名这里都认，指的也是同一种', () => {
		const wrong: string[] = [];
		for (const { id, aliases = [] } of bundledLanguagesInfo) {
			const names = [id, ...aliases];
			const known = new Set(names.map(languageOf));
			if (known.size > 1) wrong.push(names.join());
		}
		expect(wrong).toEqual([]);
	});

	it('写法不分大小写，不重复；不认识的照原样显示', () => {
		expect(languageOf('TypeScript')).toBe('typescript');
		expect(languageName('SH')).toBe('Shell');
		expect(languageName('')).toBe('文本');
		expect(languageName('txt')).toBe('文本');
		expect(languageName('Zig')).toBe('Zig');
		expect(languageOf('constructor')).toBeUndefined();
		expect(languages.map(([language]) => languageOf(language))).toEqual(
			languages.map(([language]) => language),
		);
	});
});
