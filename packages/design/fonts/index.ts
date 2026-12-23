import { codePoints, prepareFace, sfntSource } from './assets.ts';
import { points, unicodeRange } from './charset.ts';
import { type Face, type FamilyName, faces, type Weight } from './faces.ts';
import { fallbackCss, publisher } from './output.ts';
import { defaultCache, ensureSource, ensureSources } from './sources.ts';

export { baseChars } from './charset.ts';
export type { Face, FaceGroup, FamilyName, Weight } from './faces.ts';
export { ensureSources, faces };

export interface BuildOptions {
	/** 写入 WOFF2 和各许可原文的目录。 */
	outDir: string;
	/** CSS 中的资源地址前缀，可写相对路径或 CDN 地址。 */
	publicPath: string;
	/** 源文件位于此目录的 sources/ 下。默认使用 packages/design/.cache/。 */
	cacheDir?: string;
}

export interface SubsetSpec {
	/** 调用方自定的标识，原样带回结果。 */
	id: string;
	face: Face;
	/** 整份输出的西文字面不看它取子集，只用于缺字报告。 */
	text?: string;
	/** 只为请求的码位声明 unicode-range，让浏览器按需下载同一字面的各片。 */
	ranged?: boolean;
}

export interface SubsetFile {
	id: string;
	family: FamilyName;
	weight: Weight;
	italic: boolean;
	url: string;
	bytes: number;
	/** 只含当前文件的一条 @font-face 规则。 */
	rule: string;
	/** 源字面缺少的请求字符，按码位升序排列。 */
	missing: string;
}

export interface FullFonts {
	/** 完整样式表，含回退族。 */
	css: string;
	fallbackCss: string;
}

/** 按输入顺序返回各子集。 */
export async function buildSubsets(
	options: BuildOptions & { subsets: readonly SubsetSpec[] },
): Promise<{ files: readonly SubsetFile[]; fallbackCss: string }> {
	const cacheDir = options.cacheDir ?? defaultCache;
	const covered = new Map<Face, ReadonlySet<number>>();
	for (const face of new Set(options.subsets.map((spec) => spec.face))) {
		await ensureSource(face, cacheDir);
		covered.set(face, await codePoints(face, cacheDir));
	}
	const publish = await publisher(options);
	const files: SubsetFile[] = [];
	for (const { id, face, text = '', ranged } of options.subsets) {
		const chars = points(text);
		const missing = chars.filter((cp) => !covered.get(face)?.has(cp));
		const prepared = await prepareFace(face, cacheDir, chars);
		const [asset] = prepared.assets;
		if (!asset) throw new Error(`子集 ${id} 缺少字体产物`);
		files.push({
			id,
			missing: String.fromCodePoint(...missing),
			...(await publish(prepared, ranged ? { ...asset, range: unicodeRange(chars) } : asset)),
		});
	}
	return { files, fallbackCss };
}

/** 整份源字体，转成不压缩的 SFNT；构建期画分享图用。 */
export async function readSfnt(face: Face, cacheDir = defaultCache): Promise<Buffer> {
	await ensureSource(face, cacheDir);
	return sfntSource(face, cacheDir);
}

/** 全字符集分片。默认声明精确码位，紧凑模式按字频分层并声明区间。 */
export async function buildFullFonts(
	options: BuildOptions & { compact?: boolean },
): Promise<FullFonts> {
	const cacheDir = options.cacheDir ?? defaultCache;
	await ensureSources({ cacheDir });
	const publish = await publisher(options);
	const rules = [];
	for (const face of faces) {
		const prepared = await prepareFace(
			face,
			cacheDir,
			options.compact && !face.whole ? 'compact' : 'full',
		);
		for (const asset of prepared.assets) rules.push((await publish(prepared, asset)).rule);
	}
	return { css: `${rules.join('\n\n')}\n\n${fallbackCss}`, fallbackCss };
}
