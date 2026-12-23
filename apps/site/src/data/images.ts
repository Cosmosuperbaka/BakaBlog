import type { Media, MediaRef } from '@bakablog/contract';

export interface ImageAsset {
	width: number;
	height: number;
	placeholder: string;
	src: string;
	variants: { width: number; height: number; avif: string; webp: string }[];
}

export interface ImageView extends ImageAsset {
	alt: string;
}

export function srcset(image: ImageAsset, format: 'avif' | 'webp') {
	return image.variants.map((variant) => `${variant[format]} ${variant.width}w`).join(', ');
}

export type ImageRecord = Pick<Media, 'id' | 'path'> & { asset: ImageAsset };

/** 图可能已经从媒体库里没了，查不到时给空，由用的地方决定怎么退。 */
export function imageLibrary(records: ImageRecord[]) {
	const byId = new Map(records.map(({ id, asset }) => [id, asset]));
	const media = new Map(records.map(({ path, asset }) => [path, asset]));
	const bySrc = new Map(records.map(({ asset }) => [asset.src, asset]));
	function image({ mediaId, alt }: MediaRef): ImageView | null {
		const asset = byId.get(mediaId);
		return asset ? { ...asset, alt } : null;
	}
	/** 地址里的汉字可以写成百分号编码，也可能编码得不对。 */
	function find(path: string) {
		if (media.has(path)) return media.get(path);
		try {
			return media.get(decodeURI(path));
		} catch {
			return;
		}
	}
	return { image, find, media, bySrc };
}
