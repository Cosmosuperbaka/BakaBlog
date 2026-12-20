import { mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { advanceOf } from '@bakablog/typeset/font';
import { create } from 'fontkit';
import { expect, test, vi } from 'vitest';
import { includesIgnoredCodePoint, planChunks, unicodeRange } from './charset.ts';
import { buildFullFonts, buildSubsets, faces } from './index.ts';
import { sourcePath } from './sources.ts';
import { widthGroups } from './widths.ts';

// 各角色共用一份合法的小字体，可在无网络、无中文源文件的 CI 上跑通两个公开入口。
vi.mock('./faces.ts', async (importOriginal) => {
	const original = await importOriginal<typeof import('./faces.ts')>();
	const mono = original.faces.find((face) => face.id === 'mono-400');
	if (!mono) throw Error('缺少测试字体');
	return {
		...original,
		faces: original.faces.map((face) => ({
			...face,
			downloadUrl: null,
			source: mono.source,
			sha256: mono.sha256,
		})),
	};
});

test('公开入口冷构建、热构建换地址、精确分片和许可分发', async () => {
	const root = await mkdtemp(join(tmpdir(), 'baka-offline-'));
	try {
		const cacheDir = join(root, 'cache'),
			outDir = join(root, 'cold');
		const options = { cacheDir, outDir, publicPath: '/fonts/' };
		const formatting = '\n\t\u0085\u00ad\u200d\u2028\u2060\ufeff';
		const subsets = faces.map((face) => ({ id: face.id, face, text: face.whole ? 'code' : 'Aé' }));
		const site = await buildSubsets({
			...options,
			subsets: subsets.map((spec) => ({ ...spec, text: spec.text + formatting })),
		});
		expect(site.files).toHaveLength(faces.length);
		for (const file of site.files) expect(file.missing).toBe('');
		const css = site.files.map((f) => f.rule).join('\n') + site.fallbackCss;
		// 有字宽表的字面与本机回退各一条，Fraunces 保留原度量。
		for (const metric of ['ascent-override: 88%', 'descent-override: 12%', 'line-gap-override: 0%'])
			expect(css.match(new RegExp(metric, 'g'))).toHaveLength(
				faces.filter((face) => face.widthGroup).length + 1,
			);
		expect(css).not.toContain('unicode-range:');
		const full = await buildFullFonts(options);
		for (const group of widthGroups) {
			for (const char of formatting) {
				const cp = char.codePointAt(0) as number;
				expect(advanceOf(site.tables[group], cp)).toBeUndefined();
				expect(advanceOf(full.tables[group], cp)).toBeUndefined();
			}
		}
		expect(full.css.endsWith(site.fallbackCss)).toBe(true);
		expect(full.fallbackCss).toBe(site.fallbackCss);
		const rules = full.css.split('@font-face').filter((s) => s.includes('url('));
		const expected = [];
		for (const face of faces) {
			const original = create(await readFile(sourcePath(face, cacheDir)));
			if (!('characterSet' in original)) throw Error('预期单字面字体');
			const chars = original.characterSet.filter(
				(cp) => !includesIgnoredCodePoint(cp) && original.hasGlyphForCodePoint(cp),
			);
			for (const chunk of planChunks(chars, face)) expected.push({ face, chunk });
		}
		expect(rules.length).toBe(expected.length);
		for (const [i, rule] of rules.entries()) {
			const name = rule.match(/url\("\/fonts\/([^"]+)"\)/)?.[1] ?? '';
			const f = create(await readFile(join(outDir, name)));
			if (!('characterSet' in f)) throw Error('预期单字面字体');
			const { face, chunk: assigned } = expected[i] as (typeof expected)[number];
			if (face.whole) expect(rule).not.toContain('unicode-range');
			else expect(rule).toContain(`unicode-range: ${unicodeRange(assigned)};`);
			expect(rule).toContain(`font-style: ${face.italic ? 'italic' : 'normal'};`);
			expect(assigned.every((cp) => f.hasGlyphForCodePoint(cp))).toBe(true);
		}
		const hotDir = join(root, 'hot');
		const list = async () => {
			const names = await readdir(cacheDir, { recursive: true });
			return Promise.all(names.map(async (f) => [f, (await stat(join(cacheDir, f))).mtimeMs]));
		};
		const timestamps = await list();
		const hot = { ...options, outDir: hotDir, publicPath: '/static/fonts' };
		const next = await buildSubsets({
			...hot,
			subsets: subsets.map((s) =>
				s.face.family === 'Baka Serif' ? { ...s, text: 'éAA\n', ranged: true } : s,
			),
		});
		for (const file of next.files) {
			if (file.family === 'Baka Serif') expect(file.rule).toContain('unicode-range: U+41,U+E9;');
			else expect(file.rule).not.toContain('unicode-range:');
		}
		const nextFull = await buildFullFonts(hot);
		expect(next.tables).toEqual(site.tables);
		expect(nextFull.tables).toEqual(full.tables);
		expect(nextFull.css).toBe(full.css.replaceAll('/fonts/', '/static/fonts/'));
		expect(next.files.map((f) => basename(f.url))).toEqual(site.files.map((f) => basename(f.url)));
		expect(await list()).toEqual(timestamps);
		for (const file of await readdir(outDir))
			expect(await readFile(join(hotDir, file))).toEqual(await readFile(join(outDir, file)));
	} finally {
		await rm(root, { recursive: true, force: true });
	}
}, 60000);
