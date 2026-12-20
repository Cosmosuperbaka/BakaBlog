/**
 * 各字重的西文前进宽不同，而排版引擎按族名取一张字宽表，所以思源宋体的三个字重各立一个族名。
 * 样式里要成对使用：族名与字重一起换，单写 font-weight 不会换到对应的字面。
 */
export type HanFamily = 'Baka Serif' | 'Baka Serif Bold' | 'Baka Serif Black';
export type LatinFamily = 'Baka Fraunces' | 'Baka Mono';
export type FamilyName = HanFamily | LatinFamily;
export type WidthGroup = 'serif' | 'bold' | 'black' | 'mono';
export type Weight = 300 | 400 | 700 | 900;

export interface Face {
	/** 产物文件名与缓存目录的前缀，全表唯一。 */
	readonly id: string;
	readonly family: FamilyName;
	readonly weight: Weight;
	readonly italic: boolean;
	/** Fraunces 只作装饰与题名，不交给排版引擎，没有字宽表。 */
	readonly widthGroup: WidthGroup | null;
	/** 只含西文的小字面整份输出，不按文字取子集。 */
	readonly whole: boolean;
	/** 下载字体在缓存的 sources/ 下，仓库自带字体在 fonts/vendor/ 下。 */
	readonly source: string;
	/** 随仓库分发的源文件没有下载地址。 */
	readonly downloadUrl: string | null;
	readonly sha256: string;
	readonly upstreamName: string;
	readonly author: string;
	readonly projectUrl: string;
	readonly license: 'SIL Open Font License 1.1';
	readonly licenseFile: string;
}

const license = 'SIL Open Font License 1.1';
export const styles = { 300: 'Light', 400: 'Regular', 700: 'Bold', 900: 'Black' } as const;

function han(family: HanFamily, widthGroup: WidthGroup, weight: 400 | 700 | 900, sha256: string) {
	const source = `NotoSerifSC-${styles[weight]}.otf`;
	return {
		id: `serif-${weight}`,
		family,
		weight,
		italic: false,
		widthGroup,
		whole: false,
		source,
		downloadUrl: `https://raw.githubusercontent.com/notofonts/noto-cjk/Serif2.003/Serif/SubsetOTF/SC/${source}`,
		sha256,
		upstreamName: `思源宋体（Noto Serif SC）${styles[weight]}`,
		author: 'Adobe、Google 及贡献者',
		projectUrl: 'https://github.com/notofonts/noto-cjk',
		license,
		licenseFile: 'NotoSerif-OFL.txt',
	} satisfies Face;
}

function latin(family: LatinFamily, weight: Weight, italic: boolean, sha256: string) {
	const mono = family === 'Baka Mono';
	const id = `${mono ? 'mono' : 'fraunces'}-${weight}${italic ? 'i' : ''}`;
	return {
		id,
		family,
		weight,
		italic,
		widthGroup: mono ? 'mono' : null,
		whole: true,
		source: `${id}.latin.woff2`,
		downloadUrl: null,
		sha256,
		upstreamName: `${mono ? 'Courier Prime' : 'Fraunces'} ${styles[weight]}${italic ? ' Italic' : ''}`,
		author: mono ? 'The Courier Prime Project Authors' : 'The Fraunces Project Authors',
		projectUrl: mono
			? 'https://github.com/quoteunquoteapps/CourierPrime'
			: 'https://github.com/undercasetype/Fraunces',
		license,
		licenseFile: mono ? 'CourierPrime-OFL.txt' : 'Fraunces-OFL.txt',
	} satisfies Face;
}

export const faces: readonly Face[] = [
	han(
		'Baka Serif',
		'serif',
		400,
		'e8f396decc1f0963a016a989c3d8852e863d1350996f573860a80767c83a1cd3',
	),
	han(
		'Baka Serif Bold',
		'bold',
		700,
		'24693d48bdb9152f0a06b02af625638a1097abd6de4010ebba027f6e82710527',
	),
	han(
		'Baka Serif Black',
		'black',
		900,
		'91dde57622845beeb663f300813999febdb7fcd5e451bde199d7c954a9740cb4',
	),
	latin(
		'Baka Fraunces',
		300,
		false,
		'48b72cb3243aafdc77aa989fb0b0378b3bc31022260efda9364206194b05684b',
	),
	latin(
		'Baka Fraunces',
		400,
		false,
		'9151cec1a49850c8db2021fe08e8ef70623a44e01df60b6cb81cb222645fce1c',
	),
	latin(
		'Baka Fraunces',
		300,
		true,
		'295871b57ff76cdec8606fe4e61fba5f7a2a36b6bdc8b0e72c2fdbe41b28f443',
	),
	latin(
		'Baka Fraunces',
		400,
		true,
		'aa0f674dc41c115da657ffa16e27ddd0d06c60220725ef57a97b53390f8d34bf',
	),
	latin(
		'Baka Fraunces',
		900,
		true,
		'18f5408c1f9a583a508329dade4aea3798af4f9a21ca129a6b4a946c76ca6390',
	),
	latin(
		'Baka Mono',
		400,
		false,
		'3c2465c6c5a5a165893a8f27fc81d4ae5f5dbba042b1fdc6e67abb2a1446956d',
	),
	latin(
		'Baka Mono',
		700,
		false,
		'29dca2d336f43080f1f83d232fc6def7c889ca2d6fe40f5f288db959a3ea0645',
	),
	latin('Baka Mono', 400, true, '53a0d4e11760566590a51bf7422fdaa8c7a847957c674300f5e5d6c059728cfe'),
];
