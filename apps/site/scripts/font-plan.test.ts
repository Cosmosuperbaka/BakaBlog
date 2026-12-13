import { expect, it } from 'vitest';
import { textFor } from './font-plan.ts';

it('可换成楷体的正文同时计入宋体与楷体，代码另计等宽', () => {
	const usage = textFor(
		'<h1>标题</h1><div data-font="body"><p>正文<code>ab</code></p></div><blockquote>引</blockquote><script>不算</script>',
	);
	expect(usage.serif).toBe(textFor('<p>标题正文ab引</p>').serif);
	expect([...usage.kai].sort().join('')).toBe([...'正文ab引'].sort().join(''));
	expect(usage.mono).toBe('ab');
});
