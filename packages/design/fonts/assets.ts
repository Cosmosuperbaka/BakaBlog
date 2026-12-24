import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import fontverter from 'fontverter';
import { Blob, Font, Face as HbFace } from 'harfbuzzjs';
import subsetFont from 'subset-font';
import { atomicFile } from '../atomic-file.ts';
import {
	compactChunks,
	includesIgnoredCodePoint,
	planChunks,
	selectors,
	unicodeRange,
} from './charset.ts';
import { type Face, faces } from './faces.ts';
import { rewriteSfnt, roleNames } from './sfnt.ts';
import { digest, isMissing, sourcePath } from './sources.ts';

interface Asset {
	name: string;
	bytes: number;
	range?: string;
}
// 修改子集、分层规则、字表或转换器后提升版本，避免复用旧的二进制产物。
export const version = 'fonts-v5';
function faceCache(face: Face, cacheDir: string) {
	return join(cacheDir, version, face.id, face.sha256);
}
/** 旧版本的产物和换下来的源字体再也用不到，一份就有几十 MB。正在下载的临时文件不动。 */
export async function sweepCache(cacheDir: string) {
	const used = new Set(faces.map((face) => sourcePath(face, cacheDir)));
	const list = async (dir: string) => {
		const names = await readdir(dir).catch(() => []);
		return names.map((name) => join(dir, name));
	};
	const stale = [
		...(await list(cacheDir)).filter((path) => /fonts-v\d+$/.test(path) && !path.endsWith(version)),
		...(await list(join(cacheDir, 'sources'))).filter(
			(path) => /\.(?:otf|ttf)$/.test(path) && !used.has(path),
		),
	];
	// 前台与管理界面会同时构建，两边抢着删时谁删成都行；这次没删掉，下次构建再来。
	for (const path of stale) await rm(path, { recursive: true, force: true }).catch(() => {});
}
export async function sfntSource(face: Face, cacheDir: string) {
	return fontverter.convert(await readFile(sourcePath(face, cacheDir)), 'sfnt');
}
function fontError(face: Face, cause: unknown) {
	return new Error(`处理 ${face.source} 失败：${cause instanceof Error ? cause.message : cause}`, {
		cause,
	});
}
/** 缓存里的清单。没有、或者写到一半断掉的，都给空。 */
async function readCached<T>(path: string): Promise<T | undefined> {
	try {
		return JSON.parse(await readFile(path, 'utf8'));
	} catch (error) {
		if (isMissing(error) || error instanceof SyntaxError) return;
		throw error;
	}
}
const assetName = (face: Face, bytes: Buffer) => `${face.id}.${digest(bytes).slice(0, 10)}.woff2`;
/** 文件名里带着内容的散列。逐个核对，缺了、截短了的不能照样发布出去。 */
async function isIntact(face: Face, dir: string, assets: Asset[]) {
	for (const { name } of assets) {
		try {
			if (assetName(face, await readFile(join(dir, name))) !== name) return false;
		} catch (error) {
			if (isMissing(error)) return false;
			throw error;
		}
	}
	return true;
}
/** 源字体里有字形的码位，升序。 */
function coverage(sfnt: Buffer) {
	const face = new HbFace(new Blob(sfnt));
	const font = new Font(face);
	const codePoints = [...face.collectUnicodes()]
		.filter((cp) => !includesIgnoredCodePoint(cp) && font.nominalGlyph(cp) !== undefined)
		.sort((left, right) => left - right);
	if (!codePoints.length) throw new Error('字体没有可读取的 cmap');
	return codePoints;
}
/** 同一份源字体只解析一次，之后从缓存里读，缺字报告据此列出。 */
export async function codePoints(face: Face, cacheDir: string): Promise<ReadonlySet<number>> {
	const dir = faceCache(face, cacheDir);
	const path = join(dir, 'coverage.json');
	const cached = await readCached<number[]>(path);
	if (cached) return new Set(cached);
	try {
		const list = coverage(await sfntSource(face, cacheDir));
		await mkdir(dir, { recursive: true });
		await atomicFile(path, (tmp) => writeFile(tmp, JSON.stringify(list)));
		return new Set(list);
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
	const key = full ? requested : face.whole ? 'whole' : digest(JSON.stringify(requested));
	const dir = join(faceCache(face, cacheDir), key);
	const manifestPath = join(dir, 'index.json');
	const cached = await readCached<Asset[]>(manifestPath);
	if (cached && (await isIntact(face, dir, cached))) return { face, dir, assets: cached };
	await mkdir(dir, { recursive: true });
	try {
		const sfnt = await sfntSource(face, cacheDir);
		const name = roleNames(sfnt, face);
		const plan = requested === 'compact' ? compactChunks : planChunks;
		const chunks = full ? plan(coverage(sfnt), face) : [requested];
		const assets: Asset[] = [];
		for (const chars of chunks) {
			const text = face.whole
				? undefined
				: chars.map((cp) => String.fromCodePoint(cp)).join('') + selectors;
			const subset = await subsetFont(sfnt, text, {
				targetFormat: 'sfnt',
				noHinting: true,
				keepAllGlyphs: face.whole,
			});
			const buffer = await fontverter.convert(rewriteSfnt(subset, name, face), 'woff2');
			const filename = assetName(face, buffer);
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
