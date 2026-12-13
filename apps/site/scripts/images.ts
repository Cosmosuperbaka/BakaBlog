import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { type ExportSnapshot, type Media, maxImagePixels } from '@bakablog/contract';
import { buildFetch } from '@bakablog/design/build-fetch';
import exifr from 'exifr';
import sharp from 'sharp';
import type { Camera, ImageAsset, ImageRecord } from '../src/data/images.ts';
import { urls } from '../src/data/urls.ts';
import { cache, digest, output, save } from './files.ts';

const widths = [480, 960, 1440, 1920];
const quality = { avif: 52, webp: 82 };

async function cameraInfo(exif: Buffer): Promise<Camera> {
	const bytes = exif.toString('ascii', 0, 6) === 'Exif\0\0' ? exif.subarray(6) : exif;
	const tags = await exifr.parse(bytes, {
		gps: false,
		xmp: false,
		iptc: false,
		ifd1: false,
		interop: false,
		makerNote: false,
		userComment: false,
		reviveValues: false,
		pick: [
			'Model',
			'LensModel',
			'FocalLength',
			'FNumber',
			'ExposureTime',
			'ISO',
			'DateTimeOriginal',
		],
	});
	return {
		model: tags?.Model,
		lens: tags?.LensModel,
		focalLength: tags?.FocalLength,
		aperture: tags?.FNumber,
		exposureSeconds: tags?.ExposureTime,
		iso: tags?.ISO,
		takenAt: tags?.DateTimeOriginal,
	};
}

function variantsOf(asset: ImageAsset) {
	return asset.variants.flatMap(({ avif, webp }) => [basename(avif), basename(webp)]);
}

export async function deriveImage(bytes: Buffer, directory: string, photo: boolean) {
	const key = digest(
		JSON.stringify([digest(bytes), widths, quality, sharp.versions, maxImagePixels, 1]),
	);
	const manifest = join(directory, `${key}.json`);
	let asset: ImageAsset | undefined;
	if (existsSync(manifest)) {
		const cached: ImageAsset = JSON.parse(readFileSync(manifest, 'utf8'));
		if (variantsOf(cached).every((name) => existsSync(join(directory, name)))) asset = cached;
	}
	const image = sharp(bytes, { limitInputPixels: maxImagePixels }).autoOrient();
	const metadata = !asset || photo ? await image.metadata() : undefined;
	if (!asset && metadata) {
		const { width } = metadata.autoOrient;
		const color = await image
			.clone()
			.resize(1, 1, { fit: 'fill' })
			.removeAlpha()
			.toColourspace('srgb')
			.raw()
			.toBuffer();
		const variants: ImageAsset['variants'] = [];
		for (const size of new Set([
			...widths.filter((value) => value < width),
			Math.min(width, 1920),
		])) {
			const resized = image.clone().resize({ width: size, withoutEnlargement: true });
			async function encode(format: keyof typeof quality) {
				const result = await resized
					.clone()
					.toFormat(format, { quality: quality[format] })
					.toBuffer({ resolveWithObject: true });
				const name = `${digest(result.data).slice(0, 24)}-${size}.${format}`;
				save(join(directory, name), result.data);
				return { src: urls.media + name, height: result.info.height };
			}
			const [avif, webp] = await Promise.all([encode('avif'), encode('webp')]);
			variants.push({ width: size, height: webp.height, avif: avif.src, webp: webp.src });
		}
		const largest = variants.at(-1);
		if (!largest) throw new Error('未生成派生图');
		asset = {
			width: largest.width,
			height: largest.height,
			src: largest.webp,
			placeholder: `#${color.toString('hex')}`,
			variants,
		};
		save(manifest, JSON.stringify(asset));
	}
	if (!asset) throw new Error('无法读取图片尺寸');
	const camera = photo && metadata?.exif ? await cameraInfo(metadata.exif) : undefined;
	return { asset, camera };
}

async function original(item: Media, base?: string) {
	const file = base
		? join(cache, 'originals', digest(item.sha256))
		: join(cache, 'examples', item.id, item.filename);
	if (existsSync(file)) {
		const bytes = readFileSync(file);
		if (digest(bytes) === item.sha256) return bytes;
	}
	if (!base) throw new Error(`示例图片不符：${item.id}`);
	const response = await buildFetch(new URL(item.path, base));
	if (!response.ok) throw new Error(`下载媒体失败：${item.id} HTTP ${response.status}`);
	const bytes = Buffer.from(await response.arrayBuffer());
	if (digest(bytes) !== item.sha256) throw new Error(`媒体 ${item.id} 的内容与快照不符`);
	save(file, bytes);
	return bytes;
}

export async function publishImages(snapshot: ExportSnapshot, base?: string) {
	const photos = new Set(
		snapshot.albums.flatMap((album) => album.photos.map((photo) => photo.mediaId)),
	);
	const directory = join(cache, 'variants');
	const target = join(output, urls.media);
	mkdirSync(target, { recursive: true });
	const records: ImageRecord[] = [];
	for (const item of snapshot.media) {
		const result = await deriveImage(await original(item, base), directory, photos.has(item.id));
		for (const name of variantsOf(result.asset))
			copyFileSync(join(directory, name), join(target, name));
		records.push({ id: item.id, path: item.path, ...result });
	}
	return records;
}
