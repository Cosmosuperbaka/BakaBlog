import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';
import { longWords } from './fixtures/long-words.ts';
import { planParagraph, prepareParagraph, typeset } from './src/index.ts';

const table = JSON.parse(
	readFileSync(new URL('./fixtures/tables/serif.json', import.meta.url), 'utf8'),
);
const font = {
	id: 'serif',
	tables: [table],
	measure(s) {
		throw new Error(`基准含表外字：${s}`);
	},
};
const sample =
	'午后收起《潮汐笔记》，沿着河岸走了约 350 米。桥洞下有人问：“那盏灯还能亮吗？”我把记录存进 Field Notes，回头看见水面上浮着一小块蓝天。';
const make = (start, n) => [
	{
		kind: 'text',
		text: sample.repeat(Math.ceil((start + n) / sample.length)).slice(start, start + n),
		font,
		size: 18,
		fullWidth: true,
	},
];
const long = make(0, 5000),
	article = Array.from({ length: 200 }, (_, i) => make(i % sample.length, 150));
const prepared = prepareParagraph(long),
	pages = article.map((f) => prepareParagraph(f));
function sampleTime(f) {
	for (let i = 0; i < 12; i++) f();
	const times = [];
	for (let i = 0; i < 41; i++) {
		const start = performance.now();
		f();
		times.push(performance.now() - start);
	}
	times.sort((a, b) => a - b);
	return [times[20], times[38]].map((v) => Number(v.toFixed(3)));
}
console.log(process.version, '毫秒，中位数 / P95，预热 12 次，采样 41 次');
for (const em of [20, 32, 40]) {
	const opts = { widths: em * 18 };
	console.log(
		em,
		'em 规划',
		sampleTime(() => planParagraph(prepared, opts)),
		'含准备',
		sampleTime(() => typeset(long, opts)),
	);
}
console.log(
	'200 × 150 字，32em 规划',
	sampleTime(() => {
		for (const p of pages) planParagraph(p, { widths: 576 });
	}),
	'含准备',
	sampleTime(() => {
		for (const f of article) typeset(f, { widths: 576 });
	}),
);
const { outputFiles } = await build({
	entryPoints: ['index.ts'],
	plugins: [
		{
			name: 'local-core',
			setup(build) {
				build.onResolve({ filter: /\.ts$/ }, (args) => ({
					path: args.path.replace(/^\.\//u, ''),
					namespace: 'core',
				}));
				build.onLoad({ filter: /.*/, namespace: 'core' }, (args) => ({
					contents: readFileSync(new URL(`./src/${args.path}`, import.meta.url), 'utf8'),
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
console.log(
	'ESM 字节',
	outputFiles[0].contents.length,
	'gzip -9 字节',
	gzipSync(outputFiles[0].contents, { level: 9 }).length,
);

for (const [label, text] of longWords()) {
	let calls = 0,
		units = 0;
	const fallback = {
		id: '表外',
		tables: [],
		measure(s) {
			calls++;
			units += s.length;
			return [...s].length * 8;
		},
	};
	const times = sampleTime(() => {
		calls = 0;
		units = 0;
		typeset([{ kind: 'text', text, size: 16, font: fallback }], { widths: 80 });
	});
	console.log(label, '全流程', times, '每段回调次数', calls, '测量码元合计', units);
}
