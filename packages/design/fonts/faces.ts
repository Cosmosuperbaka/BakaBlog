export type FamilyName = 'Baka Serif' | 'Baka Kai' | 'Baka Mono';
export type WidthGroup = 'serif' | 'kai' | 'mono';
export type Weight = 300 | 400 | 500;

export interface Face {
	readonly family: FamilyName;
	readonly weight: Weight;
	readonly widthGroup: WidthGroup;
	/** 下载字体在缓存的 sources/ 下，仓库自带字体在 fonts/vendor/ 下。 */
	readonly source: string;
	/** 随仓库分发的源文件没有下载地址。 */
	readonly downloadUrl: string | null;
	readonly sha256: string;
	readonly upstreamName: string;
	readonly author: string;
	readonly projectUrl: string;
	readonly license: 'IPA Font License 1.0' | 'SIL Open Font License 1.1';
	readonly licenseFile: string;
}

const github = 'https://github.com/lxgw/';
const ofl = 'SIL Open Font License 1.1';
function serif(screen: boolean, sha256: string): Face {
	const projectUrl = github + (screen ? 'LxgwNeoXiZhi-Screen' : 'LxgwNeoZhiSong');
	const source = screen ? 'LXGWNeoZhiSongScreen.ttf' : 'LXGWNeoZhiSong.ttf';
	return {
		family: 'Baka Serif',
		widthGroup: 'serif',
		weight: screen ? 400 : 300,
		source,
		sha256,
		downloadUrl: `${projectUrl}/releases/download/${screen ? '26.11.11' : 'v1.071'}/${source}`,
		upstreamName: screen ? '霞鹜新致宋屏幕版' : '霞鹜新致宋',
		author: 'LXGW（霞鹜）、IPA 及上游贡献者',
		projectUrl,
		license: 'IPA Font License 1.0',
		licenseFile: 'IPA-1.0.txt',
	};
}

function kai(weight: 400 | 500, sha256: string): Face {
	const source = `LXGWWenKaiGB-${styles[weight]}.ttf`;
	const projectUrl = `${github}LxgwWenkaiGB`;
	return {
		family: 'Baka Kai',
		widthGroup: 'kai',
		weight,
		source,
		sha256,
		downloadUrl: `${projectUrl}/releases/download/v1.530/${source}`,
		upstreamName: `霞鹜文楷 GB ${styles[weight]}`,
		author: 'LXGW（霞鹜）、Klee Project Authors',
		projectUrl,
		license: ofl,
		licenseFile: 'WenKai-GB-OFL.txt',
	};
}
export const styles = { 300: 'Light', 400: 'Regular', 500: 'Medium' } as const;

export const faces: readonly Face[] = [
	serif(true, 'a3820cf39ce6aad860088e7f127ab777acb4127bc06410a1b819f438fb7a5b63'),
	serif(false, 'fd5856f9e43513ab1ed6e50abd057b37b50f15faae1ff292c028049f168cb44f'),
	kai(400, '5561d48097d92e5ab99fe7b1459d381bbcdff533bfc479207b089c6860c3990e'),
	kai(500, '6d30174e433f33c582f6dc2e221aea0d53ca70f2f6ee12929bb60577bb24cc73'),
	{
		family: 'Baka Mono',
		widthGroup: 'mono',
		weight: 400,
		source: 'mono-400.latin.woff2',
		downloadUrl: null,
		sha256: 'c16dc8a2b9363092404818da915e75af449d2ce5fc25e1d5e5fea61421a5a2c9',
		upstreamName: 'LXGW Bright Code Regular',
		author: 'LXGW（霞鹜）、Klee Project Authors、GitHub Monaspace',
		projectUrl: `${github}LxgwBright-Code`,
		license: ofl,
		licenseFile: 'Bright-Code-OFL.txt',
	},
];
