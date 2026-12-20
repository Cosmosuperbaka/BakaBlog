import { advanceOf, type FontTable } from '@bakablog/typeset/font';
import { measureFace, prepareFace, sfntSource } from './assets.ts';
import { points, unicodeRange } from './charset.ts';
import { type Face, type FamilyName, faces, type Weight, type WidthGroup } from './faces.ts';
import { fallbackCss, publisher } from './output.ts';
import { defaultCache, ensureSource, ensureSources } from './sources.ts';
import { groupTables, type Tables, widthGroups } from './widths.ts';

export { baseChars } from './charset.ts';
export type { Face, FamilyName, Weight, WidthGroup } from './faces.ts';
export type { Tables } from './widths.ts';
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
	/** 整份输出的西文字面不看它取子集，只用于缺字报告和字宽表。 */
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
	tables: Tables;
}

/** 按输入顺序返回各子集。字宽表只对各组请求过的码位有效。 */
export async function buildSubsets(
	options: BuildOptions & { subsets: readonly SubsetSpec[] },
): Promise<{
	files: readonly SubsetFile[];
	fallbackCss: string;
	tables: Tables;
}> {
	const cacheDir = options.cacheDir ?? defaultCache;
	const requests = options.subsets.map((spec) => ({
		spec,
		face: spec.face,
		chars: points(spec.text ?? ''),
	}));
	const measured = new Map<Face, FontTable>();
	for (const face of new Set(requests.map((r) => r.face))) {
		await ensureSource(face, cacheDir);
		measured.set(face, (await measureFace(face, cacheDir)).table);
	}
	const sets = () =>
		Object.fromEntries(widthGroups.map((group) => [group, new Set<number>()])) as Record<
			WidthGroup,
			Set<number>
		>;
	const requested = sets();
	const holes = sets();
	const publish = await publisher(options);
	const files: SubsetFile[] = [];
	for (const { spec, face, chars } of requests) {
		const table = measured.get(face) as FontTable;
		let missing = '';
		for (const cp of chars) {
			if (face.widthGroup) requested[face.widthGroup].add(cp);
			if (advanceOf(table, cp) === undefined) {
				missing += String.fromCodePoint(cp);
				if (face.widthGroup) holes[face.widthGroup].add(cp);
			}
		}
		const prepared = await prepareFace(face, cacheDir, chars);
		const [asset] = prepared.assets;
		if (!asset) throw new Error(`子集 ${spec.id} 缺少字体产物`);
		files.push({
			id: spec.id,
			missing,
			...(await publish(prepared, spec.ranged ? { ...asset, range: unicodeRange(chars) } : asset)),
		});
	}
	const entries = Array.from(measured, ([face, table]) => ({ face, table }));
	return { files, fallbackCss, tables: groupTables(entries, requested, holes) };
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
	const measured = [];
	for (const face of faces) measured.push(await measureFace(face, cacheDir));
	const tables = groupTables(measured);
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
	return { tables, css: `${rules.join('\n\n')}\n\n${fallbackCss}`, fallbackCss };
}
