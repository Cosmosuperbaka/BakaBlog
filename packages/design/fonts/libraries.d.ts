declare module 'fontverter' {
	export function convert(bytes: Buffer, target: 'sfnt' | 'woff2'): Promise<Buffer>;
}
declare module 'subset-font' {
	export default function subsetFont(
		bytes: Buffer,
		text: string | undefined,
		options: {
			targetFormat: 'sfnt';
			noHinting: boolean;
			keepAllGlyphs: boolean;
		},
	): Promise<Buffer>;
}
