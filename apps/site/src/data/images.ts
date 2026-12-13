import type { Media, MediaRef } from '@bakablog/contract';

export interface Camera {
	model?: string;
	lens?: string;
	focalLength?: number;
	aperture?: number;
	exposureSeconds?: number;
	iso?: number;
	takenAt?: string;
}

export interface ImageAsset {
	width: number;
	height: number;
	placeholder: string;
	src: string;
	variants: { width: number; height: number; avif: string; webp: string }[];
}

export interface ImageView extends ImageAsset {
	alt: string;
	caption: string;
}

export function srcset(image: ImageAsset, format: 'avif' | 'webp') {
	return image.variants.map((variant) => `${variant[format]} ${variant.width}w`).join(', ');
}

export type ImageRecord = Pick<Media, 'id' | 'path'> & { asset: ImageAsset; camera?: Camera };

export function imageLibrary(records: ImageRecord[]) {
	const byId = new Map(records.map((item) => [item.id, item]));
	const media = new Map(records.map(({ path, asset }) => [path, asset]));
	const bySrc = new Map(records.map(({ asset }) => [asset.src, asset]));
	function image({ mediaId, alt }: MediaRef, caption = ''): ImageView {
		const record = byId.get(mediaId);
		if (!record) throw new Error(`快照缺少图片：${mediaId}`);
		return { ...record.asset, alt, caption };
	}
	function resolve(path: string) {
		const asset = media.get(path);
		if (!asset) throw new Error(`正文引用了快照外的图片：${path}`);
		return asset;
	}
	return { image, resolve, media, bySrc, byId };
}
