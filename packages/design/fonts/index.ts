import { advanceOf, type FontTable } from '@bakablog/typeset/font';
import { measureFace, prepareFace } from './assets.ts';
import { points, unicodeRange } from './charset.ts';
import { type Face, type FamilyName, faces, type Weight } from './faces.ts';
import { fallbackCss, publisher } from './output.ts';
import { defaultCache, ensureSource, ensureSources } from './sources.ts';
import { groupTables, type Tables } from './widths.ts';

export { baseChars } from './charset.ts';
export type { Face, FamilyName, Weight, WidthGroup } from './faces.ts';
export type { Tables } from './widths.ts';
export { ensureSources, faces };

export interface BuildOptions {
	/** 写入 WOFF2 和三个许可原文的目录。 */
	outDir: string;
	/** CSS 中的资源地址前缀，可写相对路径或 CDN 地址。 */
	publicPath: string;
	/** 源文件位于此目录的 sources/ 下。默认使用 packages/design/.cache/。 */
	cacheDir?: string;
}

export type SubsetSpec = {
	/** 调用方自定的标识，原样带回结果。 */
	id: string;
	weight: Weight;
	/** 指定同族的源字面。输出字重只改元数据和 CSS，保留源字形。 */
	sourceWeight?: Weight;
	/** CSS 族名，默认使用源字面的角色族名。 */
	as?: string;
	/** 只为请求的码位声明 unicode-range，让浏览器按需下载同一字面的各片。 */
	ranged?: boolean;
} & (
	| { family: Exclude<FamilyName, 'Baka Mono'>; text: string }
	/** 等宽字面始终整份输出，文字仅用于缺字报告和字宽表。 */
	| { family: 'Baka Mono'; text?: string }
);

export interface SubsetFile {
	id: string;
	/** 规则中的族名，已应用调用方传入的 as。 */
	family: string;
	weight: Weight;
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
	const requests = options.subsets.map((spec) => {
		const sourceWeight = spec.sourceWeight ?? spec.weight;
		const face = faces.find((f) => f.family === spec.family && f.weight === sourceWeight);
		if (!face) throw new Error(`子集 ${spec.id} 的源字面不存在：${spec.family} ${sourceWeight}`);
		return { spec, face, chars: points(spec.text ?? '') };
	});
	const measured = new Map<Face, FontTable>();
	for (const face of new Set(requests.map((r) => r.face))) {
		await ensureSource(face, cacheDir);
		measured.set(face, (await measureFace(face, cacheDir)).table);
	}
	const requested = { serif: new Set<number>(), kai: new Set<number>(), mono: new Set<number>() };
	const holes = { serif: new Set<number>(), kai: new Set<number>(), mono: new Set<number>() };
	const publish = await publisher(options);
	const files: SubsetFile[] = [];
	for (const { spec, face, chars } of requests) {
		const table = measured.get(face) as FontTable;
		let missing = '';
		for (const cp of chars) {
			requested[face.widthGroup].add(cp);
			if (advanceOf(table, cp) === undefined) {
				missing += String.fromCodePoint(cp);
				holes[face.widthGroup].add(cp);
			}
		}
		const prepared = await prepareFace({ ...face, weight: spec.weight }, cacheDir, chars);
		const [asset] = prepared.assets;
		if (!asset) throw new Error(`子集 ${spec.id} 缺少字体产物`);
		files.push({
			id: spec.id,
			missing,
			...(await publish(
				prepared,
				spec.ranged ? { ...asset, range: unicodeRange(chars) } : asset,
				spec.as ?? face.family,
			)),
		});
	}
	const entries = Array.from(measured, ([face, table]) => ({ face, table }));
	return { files, fallbackCss, tables: groupTables(entries, requested, holes) };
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
			options.compact && face.widthGroup !== 'mono' ? 'compact' : 'full',
		);
		for (const asset of prepared.assets)
			rules.push((await publish(prepared, asset, face.family)).rule);
	}
	return { tables, css: `${rules.join('\n\n')}\n\n${fallbackCss}`, fallbackCss };
}
