import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { build, normalizePath } from 'vite';
import { expect, it } from 'vitest';
import { checkedRenderer, elements, fragment } from './test-tree.ts';

it('模块 Worker 产物能解码实体，按需执行高亮、公式和图表分块', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'markdown-worker-'));
	let thread: Worker | undefined;
	try {
		await writeFile(
			join(dir, 'main.js'),
			"export const worker = new Worker(new URL('./worker.js', import.meta.url), {type:'module'});",
		);
		const entry = normalizePath(fileURLToPath(new URL('./index.ts', import.meta.url)));
		await writeFile(
			join(dir, 'worker.js'),
			`
import {createRenderer} from ${JSON.stringify(entry)};
const renderer = createRenderer();
globalThis.onmessage = async ({data}) => postMessage({html:(await renderer.render(data)).html, loaded:globalThis.loaded});
`,
		);
		let workerFile = '';
		await build({
			root: dir,
			configFile: false,
			logLevel: 'silent',
			resolve: { conditions: ['worker', 'browser', 'module'] },
			worker: {
				format: 'es',
				plugins: () => [
					{
						name: '记录分块执行',
						renderChunk(code, chunk) {
							const ids = chunk.moduleIds.map(normalizePath);
							const families = [
								'shiki',
								'katex',
								'@mermaid-js',
								'diagram-flowchart',
								'diagram-sequence',
							].filter((name) =>
								ids.some(
									(id) =>
										id.includes(`/${name}/`) || (name === 'shiki' && id.includes('/@shikijs/')),
								),
							);
							return `globalThis.loaded.push(${JSON.stringify(families)});\n${code}`;
						},
						generateBundle(_, bundle) {
							for (const file of Object.values(bundle))
								if (file.type === 'chunk' && file.isEntry) workerFile = file.fileName;
						},
					},
				],
			},
			build: {
				minify: false,
				modulePreload: false,
				rolldownOptions: { input: join(dir, 'main.js') },
			},
		});
		expect(workerFile).toBeTruthy();
		await writeFile(join(dir, 'package.json'), '{"type":"module"}');
		const bundle = pathToFileURL(join(dir, 'dist', workerFile)).href;
		await writeFile(
			join(dir, 'bootstrap.mjs'),
			`
import {parentPort} from 'node:worker_threads';
globalThis.loaded = [];
globalThis.postMessage = value => parentPort.postMessage(value);
await import(${JSON.stringify(bundle)});
parentPort.on('message', data => globalThis.onmessage({data}));
`,
		);
		thread = new Worker(pathToFileURL(join(dir, 'bootstrap.mjs')));
		const worker = thread;
		async function send(source: string) {
			const reply = once(worker, 'message');
			worker.postMessage(source);
			const [message] = await reply;
			return message as { html: string; loaded: string[][] };
		}
		const plain = await send('甲 &copy;');
		expect(plain.html).toBe('<p>甲 ©</p>');
		expect(plain.loaded.flat()).toEqual([]);
		const code = await send('~~~ts\nconst x = 1\n~~~');
		const reference = checkedRenderer();
		expect(code.html).toBe((await reference.render('~~~ts\nconst x = 1\n~~~')).html);
		expect(code.loaded.flat()).toContain('shiki');
		expect(code.loaded.flat()).not.toContain('katex');
		expect(
			elements(fragment(code.html), 'span').some((el) =>
				String(el.properties.style).includes('--shiki-light'),
			),
		).toBe(true);
		const math = await send('$x$');
		expect(math.html).toBe((await reference.render('$x$')).html);
		expect(math.loaded.flat()).toContain('katex');
		expect(elements(fragment(math.html), 'math')).toHaveLength(1);
		expect(math.loaded.flat()).not.toContain('@mermaid-js');
		const diagram = '~~~mermaid\nflowchart LR\n甲 --> 乙\n~~~';
		const drawn = await send(diagram);
		expect(drawn.html).toBe((await reference.render(diagram)).html);
		expect(elements(fragment(drawn.html), 'svg')).toHaveLength(1);
		expect(drawn.loaded.flat()).toContain('diagram-flowchart');
		expect(drawn.loaded.flat()).not.toContain('diagram-sequence');
	} finally {
		await thread?.terminate();
		await rm(dir, { recursive: true, force: true });
	}
}, 60_000);
