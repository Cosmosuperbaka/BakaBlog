import { readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { build } from 'esbuild';

export async function bundle(...entries: string[]) {
	const result = await build({
		stdin: {
			contents: entries.map((entry) => `export * from ${JSON.stringify(entry)}`).join(';'),
			loader: 'ts',
		},
		plugins: [
			{
				name: 'typeset',
				setup(builder) {
					builder.onResolve({ filter: /\.ts$/ }, ({ path, importer }) => ({
						path: posix.join(posix.dirname(importer), path),
						namespace: 'typeset',
					}));
					builder.onLoad({ filter: /.*/, namespace: 'typeset' }, ({ path }) => ({
						contents: readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'),
						loader: 'ts',
					}));
				},
			},
		],
		bundle: true,
		minify: true,
		format: 'esm',
		target: 'es2022',
		platform: 'browser',
		write: false,
	});
	return result.outputFiles[0]?.text ?? '';
}
