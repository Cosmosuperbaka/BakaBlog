import { existsSync } from 'node:fs';
import { copyFile, mkdir, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { advanceOf } from '@bakablog/typeset/font';
import {
	CLOSING,
	FULL_WIDTH_BY_FEATURE,
	OPENING,
	PAUSE,
	STOP,
	UNBREAKABLE_PAIR,
} from '@bakablog/typeset/punctuation';
import { create } from 'fontkit';
import fontverter from 'fontverter';
import * as hb from 'harfbuzzjs';
import { describe, expect, test } from 'vitest';
import { prepareFace } from './assets.ts';
import { common, points } from './charset.ts';
import { type Face, faces, styles } from './faces.ts';
import { baseChars, buildSubsets, type SubsetSpec } from './index.ts';
import { sample, sampleUsage } from './sample.ts';
import { defaultCache, digest, sourcePath } from './sources.ts';

const chinese = faces.filter((f) => !f.whole);
const mono = faces.find((f) => f.id === 'mono-400') as Face;
const missing = chinese
	.filter((f) => !existsSync(sourcePath(f, defaultCache)))
	.map((f) => f.source);
if (missing.length) console.warn(`跳过真实字体测试，sources/ 缺少 ${missing.join('、')}`);
function shape(font: hb.Font, text: string, features: hb.Feature[] = []) {
	const b = new hb.Buffer();
	b.addText(text);
	b.guessSegmentProperties();
	hb.shape(font, b, features);
	return b.getGlyphInfosAndPositions();
}

describe.skipIf(missing.length > 0)('真实字体', () => {
	test.each(chinese)('$source 标点字面与全宽汉字', async (face) => {
		const sfnt = await readFile(sourcePath(face, defaultCache));
		const source = new hb.Face(new hb.Blob(sfnt));
		const font = new hb.Font(source);
		const em = source.upem;
		const failures: string[] = [];
		for (const c of new Set(
			OPENING + CLOSING + PAUSE + STOP + FULL_WIDTH_BY_FEATURE + UNBREAKABLE_PAIR,
		)) {
			const glyph = shape(
				font,
				c,
				FULL_WIDTH_BY_FEATURE.includes(c) ? [new hb.Feature('fwid', 1)] : [],
			)[0];
			if (!glyph?.codepoint || glyph.xAdvance !== em) {
				failures.push(`${c} 前进宽 ${glyph?.xAdvance}/${em}`);
				continue;
			}
			const bounds = font.glyphExtents(glyph.codepoint);
			if (!bounds) throw Error(`${c} 缺少轮廓`);
			const left = bounds.xBearing + (glyph.xOffset ?? 0);
			const right = em - left - bounds.width;
			const limit = c === '？' ? 0.495 : 0.5;
			if (OPENING.includes(c) && left < em * limit) failures.push(`${c} 左留白 ${left}/${em}`);
			if ((CLOSING + PAUSE + STOP).includes(c) && right < em * limit)
				failures.push(`${c} 右留白 ${right}/${em}`);
		}
		for (const c of common) {
			const gid = font.nominalGlyph(c.codePointAt(0) as number);
			if (gid === undefined || font.glyphHAdvance(gid) !== em) failures.push(`${c} 缺字或不是全宽`);
		}
		expect(failures).toEqual([]);
	});
	test.each(faces)('$source 真实子集覆盖、原始度量与版面特性', async (face) => {
		const wanted = points(baseChars + sampleUsage[face.family]);
		const prepared = await prepareFace(face, defaultCache, wanted);
		const asset = prepared.assets[0];
		if (!asset) throw Error('缺少子集');
		const bytes = await readFile(join(prepared.dir, asset.name));
		const out = create(bytes),
			orig = create(await readFile(sourcePath(face, defaultCache)));
		if (!('characterSet' in out && 'characterSet' in orig)) throw Error('预期单字面字体');
		expect(out.familyName).toBe(face.family);
		expect(out.subfamilyName).toBe(styles[face.weight] + (face.italic ? ' Italic' : ''));
		for (const cp of wanted.filter((c) => orig.hasGlyphForCodePoint(c))) {
			expect(out.hasGlyphForCodePoint(cp), `U+${cp.toString(16)}`).toBe(true);
			expect(out.glyphForCodePoint(cp).advanceWidth).toBe(orig.glyphForCodePoint(cp).advanceWidth);
		}
		if (!face.whole) {
			const dstFont = new hb.Font(
				new hb.Face(new hb.Blob(await fontverter.convert(bytes, 'sfnt'))),
			);
			for (const tag of ['halt', 'chws', 'fwid', 'palt', 'kern'].filter((t) =>
				orig.availableFeatures.includes(t),
			))
				expect(out.availableFeatures).toContain(tag);
			expect(shape(dstFont, '—', [new hb.Feature('fwid', 1)])[0]?.xAdvance).toBe(out.unitsPerEm);
			expect(
				shape(dstFont, '——', [new hb.Feature('fwid', 1)]).reduce(
					(sum, g) => sum + (g.xAdvance ?? 0),
					0,
				),
			).toBe(out.unitsPerEm * 2);
			for (const t of ['fpgm', 'prep', 'cvt '])
				expect(dstFont.face.referenceTable(t)?.length ?? 0).toBe(0);
		}
	});
	test('命名子集回读、公共用字与样文、缺字、规则、地址复用和逐字节复现', async () => {
		const root = await mkdtemp(join(tmpdir(), 'baka-site-'));
		try {
			const subsets: SubsetSpec[] = [];
			for (const face of chinese) {
				subsets.push(
					{ id: `公共-${face.id}`, face, text: `${baseChars}生活与代码` },
					{ id: `文章-${face.id}`, face, text: `${sample}\u{10ffff}\u0378\u0378` },
				);
			}
			const article = subsets[1] as SubsetSpec;
			subsets.push(
				{
					...article,
					id: '重排',
					text: `${Array.from(article.text ?? '')
						.reverse()
						.join('')}雨雨\n\t\u00ad\u200b`,
				},
				{ id: '代码', face: mono, text: sampleUsage['Baka Mono'] },
				{ id: '整份等宽', face: mono },
			);
			const opts = { subsets, outDir: join(root, 'first'), publicPath: '/fonts/' };
			const first = await buildSubsets(opts);
			// 第二次只复制原字库，从空的度量和子集缓存独立重建。
			const cacheDir = join(root, 'cache');
			await mkdir(join(cacheDir, 'sources'), { recursive: true });
			for (const face of chinese)
				await copyFile(sourcePath(face, defaultCache), sourcePath(face, cacheDir));
			const again = await buildSubsets({ ...opts, cacheDir, outDir: join(root, 'again') });
			expect(again).toEqual(first);
			expect(first.files.map((f) => f.id)).toEqual(subsets.map((s) => s.id));
			const [again1, code, whole] = first.files.slice(-3);
			expect(again1?.url).toBe(first.files[1]?.url);
			expect(again1?.missing).toBe(first.files[1]?.missing);
			expect(code?.url).toBe(whole?.url);
			expect(whole?.missing).toBe('');
			expect(code?.missing).toBe('瞰鸟');
			for (const [i, spec] of subsets.entries()) {
				const file = first.files[i];
				const { face } = spec;
				if (!file || !face.widthGroup) throw Error('缺少子集或源字面');
				const bytes = await readFile(join(opts.outDir, basename(file.url)));
				expect(file.url).toBe(`/fonts/${face.id}.${digest(bytes).slice(0, 10)}.woff2`);
				expect(file.bytes).toBe(bytes.length);
				expect(file.family).toBe(face.family);
				expect(file.weight).toBe(face.weight);
				expect(file.rule).toContain(`font-family: "${file.family}";`);
				expect(file.rule).toContain(`url("${file.url}")`);
				expect(file.rule).not.toContain('Fallback');
				const out = create(bytes);
				const orig = create(await readFile(sourcePath(face, defaultCache)));
				if (!('characterSet' in out && 'characterSet' in orig)) throw Error('预期单字面字体');
				expect(out.familyName).toBe(face.family);
				let missing = '';
				for (const cp of points(spec.text ?? '')) {
					const present = orig.hasGlyphForCodePoint(cp);
					expect(out.hasGlyphForCodePoint(cp)).toBe(present);
					if (!present) missing += String.fromCodePoint(cp);
					expect(advanceOf(first.tables[face.widthGroup], cp)).toBe(
						present ? orig.glyphForCodePoint(cp).advanceWidth / orig.unitsPerEm : undefined,
					);
				}
				expect(file.missing).toBe(missing);
				if (spec.id.startsWith('文章')) {
					expect(out.hasGlyphForCodePoint(0x5a)).toBe(false);
					expect(missing).toContain('\u0378\u{10ffff}');
				}
			}
			const names = await readdir(opts.outDir);
			expect(names.filter((n) => n.endsWith('.woff2'))).toHaveLength(chinese.length * 2 + 1);
			for (const name of names)
				expect(await readFile(join(root, 'again', name))).toEqual(
					await readFile(join(opts.outDir, name)),
				);
			for (const f of new Set(faces.map((f) => f.licenseFile)))
				expect(await readFile(join(opts.outDir, f))).toEqual(
					await readFile(join(import.meta.dirname, 'licenses', f)),
				);
		} finally {
			await rm(root, { recursive: true, force: true });
		}
	}, 60000);
});
