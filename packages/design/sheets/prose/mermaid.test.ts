import { readFile } from 'node:fs/promises';
import { createRenderer } from '@bakablog/markdown/render';
import { expect, it } from 'vitest';

it('全部写法样张实际画出五种图，另留一张源码回退示例', async () => {
	const markdown = await readFile(new URL('./all.md', import.meta.url), 'utf8');
	const { html } = await createRenderer().render(markdown);
	for (const kind of ['flowchart', 'sequence', 'state', 'class', 'er'])
		expect(html).toContain(`<svg class="md-mermaid-${kind}"`);
	expect(html.match(/class="md-mermaid-source"/g)).toHaveLength(1);
	expect(html).toContain('data-error="暂不支持这种图表"');
});
