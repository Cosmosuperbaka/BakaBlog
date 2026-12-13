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
import { faces, styles } from './faces.ts';
import { baseChars, buildSubsets, type SubsetSpec } from './index.ts';
import { sample, sampleUsage } from './sample.ts';
import { defaultCache, digest, sourcePath } from './sources.ts';
import { encodeWidths, groupTables, readWidths } from './widths.ts';

const chinese = faces.filter((f) => f.widthGroup !== 'mono');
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
	test.each(chinese)('$source 标点字面、全宽汉字与西文字偶', async (face) => {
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
			// 文楷 GB Medium 的全角问号原始右留白为 492/1000，保留上游轮廓并锁定此值。
			if (face.family === 'Baka Kai' && face.weight === 500 && c === '\uFF1F') {
				expect([right, em]).toEqual([492, 1000]);
				continue;
			}
			const limit = c === '？' ? 0.495 : 0.5;
			if (OPENING.includes(c) && left < em * limit) failures.push(`${c} 左留白 ${left}/${em}`);
			if ((CLOSING + PAUSE + STOP).includes(c) && right < em * limit)
				failures.push(`${c} 右留白 ${right}/${em}`);
		}
		for (const c of common) {
			const gid = font.nominalGlyph(c.codePointAt(0) as number);
			if (gid === undefined || font.glyphHAdvance(gid) !== em) failures.push(`${c} 缺字或不是全宽`);
		}
		if (source.getTableFeatureTags('GPOS').includes('kern') || source.referenceTable('kern')) {
			const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
			for (const a of alphabet)
				for (const b of alphabet) {
					const pair = a + b;
					const base = shape(font, pair, [new hb.Feature('kern', 0)]);
					const kerned = shape(font, pair, [new hb.Feature('kern', 1)]);
					if (JSON.stringify(base) !== JSON.stringify(kerned))
						failures.push(`${pair} 出现字偶间距`);
				}
		}
		expect(failures).toEqual([]);
	});
	test.each(['serif', 'kai'] as const)('%s 组所有重合码位的 hmtx 一致', async (group) => {
		const entries = await Promise.all(
			chinese
				.filter((f) => f.widthGroup === group)
				.map(async (face) => {
					const { unitsPerEm, widths } = readWidths(await readFile(sourcePath(face, defaultCache)));
					return { face, table: encodeWidths(unitsPerEm, widths) };
				}),
		);
		expect(() => groupTables(entries)).not.toThrow();
	});
	test.each(faces)('$source 真实子集覆盖、原始度量、版面特性与变体', async (face) => {
		const wanted = points(baseChars + sampleUsage[face.family]);
		const prepared = await prepareFace(face, defaultCache, wanted);
		const asset = prepared.assets[0];
		if (!asset) throw Error('缺少子集');
		const bytes = await readFile(join(prepared.dir, asset.name));
		const out = create(bytes),
			orig = create(await readFile(sourcePath(face, defaultCache)));
		if (!('characterSet' in out && 'characterSet' in orig)) throw Error('预期单字面字体');
		expect(out.familyName).toBe(face.family);
		expect(out.subfamilyName).toBe(styles[face.weight]);
		for (const cp of wanted.filter((c) => orig.hasGlyphForCodePoint(c))) {
			expect(out.hasGlyphForCodePoint(cp), `U+${cp.toString(16)}`).toBe(true);
			expect(out.glyphForCodePoint(cp).advanceWidth).toBe(orig.glyphForCodePoint(cp).advanceWidth);
		}
		if (face.widthGroup !== 'mono') {
			const srcFont = new hb.Font(
				new hb.Face(new hb.Blob(await readFile(sourcePath(face, defaultCache)))),
			);
			const dstFont = new hb.Font(
				new hb.Face(new hb.Blob(await fontverter.convert(bytes, 'sfnt'))),
			);
			for (const tag of ['halt', 'chws', 'fwid', 'palt', 'kern'].filter((t) =>
				orig.availableFeatures.includes(t),
			))
				expect(out.availableFeatures).toContain(tag);
			for (const vs of [0xfe00, 0xfe01]) {
				expect(dstFont.variationGlyph(0x201c, vs)).toBeDefined();
				expect(shape(dstFont, `“${String.fromCodePoint(vs)}`)[0]?.xAdvance).toBe(
					shape(srcFont, `“${String.fromCodePoint(vs)}`)[0]?.xAdvance,
				);
			}
			expect(shape(dstFont, '“', [new hb.Feature('fwid', 1)])[0]?.xAdvance).toBe(out.unitsPerEm);
			for (const t of ['fpgm', 'prep', 'cvt '])
				expect(dstFont.face.referenceTable(t)?.length ?? 0).toBe(0);
		}
	});
	test('标题两档保留新致宋原版轮廓，与同字重的屏幕版分开缓存', async () => {
		const outDir = await mkdtemp(join(tmpdir(), 'baka-display-'));
		try {
			const serif = { family: 'Baka Serif', text: '忘却之庭' } as const;
			const { files } = await buildSubsets({
				outDir,
				publicPath: '/fonts/',
				subsets: [
					{ ...serif, id: '原版', weight: 300 },
					{ ...serif, id: '屏幕版', weight: 400 },
					{ ...serif, id: '标题', weight: 400, sourceWeight: 300, as: 'Baka Serif Display' },
				],
			});
			const outlines = [];
			for (const file of files) {
				const bytes = await readFile(join(outDir, basename(file.url)));
				const face = new hb.Face(new hb.Blob(await fontverter.convert(bytes, 'sfnt')));
				const glyf = face.referenceTable('glyf');
				if (!glyf) throw Error('缺少字形轮廓');
				outlines.push(digest(Buffer.from(glyf)));
				expect(Buffer.from(face.referenceTable('OS/2') ?? []).readUInt16BE(4)).toBe(file.weight);
			}
			expect(files[2]?.rule).toContain('font-weight: 400;');
			expect(outlines[2]).toBe(outlines[0]);
			expect(outlines[2]).not.toBe(outlines[1]);
		} finally {
			await rm(outDir, { recursive: true, force: true });
		}
	});
	test('命名子集回读、公共用字与样文、缺字、规则、地址复用和逐字节复现', async () => {
		const root = await mkdtemp(join(tmpdir(), 'baka-site-'));
		try {
			const subsets: SubsetSpec[] = [];
			for (const face of chinese) {
				const { family, weight } = face;
				subsets.push(
					{ id: `公共-${family}-${weight}`, family, weight, text: `${baseChars}忘却之庭` },
					{
						id: `文章-${family}-${weight}`,
						family,
						weight,
						as: `${family} 正文`,
						text: `${sample}\u{10ffff}\u0378\u0378`,
					},
				);
			}
			const article = subsets[1] as SubsetSpec;
			subsets.push(
				{
					...article,
					id: '重排',
					as: '另一个族',
					text: `${Array.from(article.text ?? '')
						.reverse()
						.join('')}雨雨\n\t\u00ad\u200b`,
				},
				{ id: '代码', family: 'Baka Mono', weight: 400, text: sampleUsage['Baka Mono'] },
				{ id: '整份等宽', family: 'Baka Mono', weight: 400 },
			);
			const opts = { subsets, outDir: join(root, 'first'), publicPath: '/fonts/' };
			const first = await buildSubsets(opts);
			// 第二次只复制四份原字库，从空的度量和子集缓存独立重建。
			const cacheDir = join(root, 'cache');
			await mkdir(join(cacheDir, 'sources'), { recursive: true });
			for (const face of chinese)
				await copyFile(sourcePath(face, defaultCache), sourcePath(face, cacheDir));
			const again = await buildSubsets({ ...opts, cacheDir, outDir: join(root, 'again') });
			expect(again).toEqual(first);
			expect(first.files.map((f) => f.id)).toEqual(subsets.map((s) => s.id));
			expect(first.files[8]?.url).toBe(first.files[1]?.url);
			expect(first.files[8]?.missing).toBe(first.files[1]?.missing);
			expect(first.files[9]?.url).toBe(first.files[10]?.url);
			expect(first.files[10]?.missing).toBe('');
			expect(first.files[9]?.missing).toBe('瞰鸟');
			for (const [i, spec] of subsets.entries()) {
				const file = first.files[i];
				const face = faces.find((f) => f.family === spec.family && f.weight === spec.weight);
				if (!file || !face) throw Error('缺少子集或源字面');
				const bytes = await readFile(join(opts.outDir, basename(file.url)));
				expect(file.url).toBe(
					`/fonts/${face.widthGroup}-${face.weight}.${digest(bytes).slice(0, 10)}.woff2`,
				);
				expect(file.bytes).toBe(bytes.length);
				expect(file.family).toBe(spec.as ?? spec.family);
				expect(file.weight).toBe(spec.weight);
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
				if (face.widthGroup === 'kai')
					expect(out.hasGlyphForCodePoint('瞰'.codePointAt(0) as number)).toBe(false);
			}
			const names = await readdir(opts.outDir);
			expect(names.filter((n) => n.endsWith('.woff2'))).toHaveLength(9);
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
