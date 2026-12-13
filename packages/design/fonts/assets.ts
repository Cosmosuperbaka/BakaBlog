import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { FontTable } from '@bakablog/typeset/font';
import fontverter from 'fontverter';
import subsetFont from 'subset-font';
import { compactChunks, planChunks, selectors, unicodeRange } from './charset.ts';
import type { Face } from './faces.ts';
import { rewriteSfnt, roleNames } from './sfnt.ts';
import { atomicFile, digest, isMissing, sourcePath } from './sources.ts';
import { encodeWidths, readWidths } from './widths.ts';

interface Asset {
	name: string;
	bytes: number;
	range?: string;
}
// 修改子集、度量、分层规则、字表或转换器后提升版本，避免复用旧的二进制产物。
const version = 'fonts-v3';
function faceCache(face: Face, cacheDir: string) {
	return join(cacheDir, version, `${face.widthGroup}-${face.weight}`, face.sha256);
}
async function sfntSource(face: Face, cacheDir: string) {
	return fontverter.convert(await readFile(sourcePath(face, cacheDir)), 'sfnt');
}
function fontError(face: Face, cause: unknown) {
	return new Error(`处理 ${face.source} 失败：${cause instanceof Error ? cause.message : cause}`, {
		cause,
	});
}
/** 同一份源字体的全量度量只提取一次，分片前即可发现所有字宽冲突。 */
export async function measureFace(face: Face, cacheDir: string) {
	const dir = faceCache(face, cacheDir);
	const path = join(dir, 'metrics.json');
	try {
		const table: FontTable = JSON.parse(await readFile(path, 'utf8'));
		return { face, table };
	} catch (error) {
		if (!isMissing(error)) throw error;
	}
	try {
		const { unitsPerEm, widths } = readWidths(await sfntSource(face, cacheDir));
		const table = encodeWidths(unitsPerEm, widths);
		await mkdir(dir, { recursive: true });
		await atomicFile(path, (tmp) => writeFile(tmp, JSON.stringify(table)));
		return { face, table };
	} catch (cause) {
		throw fontError(face, cause);
	}
}
export async function prepareFace(
	face: Face,
	cacheDir: string,
	requested: readonly number[] | 'full' | 'compact' = 'full',
) {
	const full = typeof requested === 'string';
	const key = full
		? requested
		: face.widthGroup === 'mono'
			? 'whole'
			: digest(JSON.stringify(requested));
	const dir = join(faceCache(face, cacheDir), key);
	const manifestPath = join(dir, 'index.json');
	try {
		const assets: Asset[] = JSON.parse(await readFile(manifestPath, 'utf8'));
		return { face, dir, assets };
	} catch (error) {
		if (!isMissing(error)) throw error;
	}
	await mkdir(dir, { recursive: true });
	try {
		const sfnt = await sfntSource(face, cacheDir);
		const name = roleNames(sfnt, face);
		const plan = requested === 'compact' ? compactChunks : planChunks;
		const chunks = full ? plan([...readWidths(sfnt).widths.keys()], face) : [requested];
		const assets: Asset[] = [];
		for (const chars of chunks) {
			const whole = face.widthGroup === 'mono';
			const text = whole
				? undefined
				: chars.map((cp) => String.fromCodePoint(cp)).join('') + selectors;
			const subset = await subsetFont(sfnt, text, {
				targetFormat: 'sfnt',
				noHinting: true,
				keepAllGlyphs: whole,
			});
			const buffer = await fontverter.convert(rewriteSfnt(subset, name, face), 'woff2');
			const filename = `${face.widthGroup}-${face.weight}.${digest(buffer).slice(0, 10)}.woff2`;
			await atomicFile(join(dir, filename), (path) => writeFile(path, buffer));
			assets.push({
				name: filename,
				bytes: buffer.length,
				...(full && { range: unicodeRange(chars, requested === 'compact') }),
			});
		}
		await atomicFile(manifestPath, (path) => writeFile(path, JSON.stringify(assets)));
		return { face, dir, assets };
	} catch (cause) {
		throw fontError(face, cause);
	}
}
