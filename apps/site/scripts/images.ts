import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import {
	type ExportSnapshot,
	type Media,
	maxImagePixels,
	maxMotionPixels,
} from '@bakablog/contract';
import { buildFetch } from '@bakablog/design/build-fetch';
import sharp, { type Sharp } from 'sharp';
import type { ImageAsset, ImageRecord } from '../src/data/images.ts';
import { urls } from '../src/data/urls.ts';
import { cache, digest, output, save } from './files.ts';
import { color } from './palette.ts';

const widths = [480, 960, 1440, 1920];
/** 动画每一帧都要占字节，不出更大的。 */
const motionWidths = [480, 960];
// 双格式共用同一套尺寸，取 WebP（16383）和 AVIF（16384）较小的单边上限。
const maxSide = 16383;
const quality = { avif: 52, webp: 82 };
const papers = Object.values(color('paper'));

function filesOf({ variants, motion = [] }: ImageAsset) {
	const urls = [
		...variants.flatMap(({ avif, webp }) => [avif, webp]),
		...motion.map((m) => m.webp),
	];
	return urls.map((url) => basename(url));
}

function luminance(hex: string) {
	const [r = 0, g = 0, b = 0] = [...Buffer.from(hex.slice(1), 'hex')].map((value) => {
		const c = value / 255;
		return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string) {
	const [low = 0, high = 0] = [luminance(a), luminance(b)].sort((x, y) => x - y);
	return (high + 0.05) / (low + 0.05);
}

/**
 * 图载入前铺的底色，载入后仍垫在图下面。透明的图缩成一点剩下的是笔画自己的颜色，拿它铺底，
 * 线稿就看不见了，所以换成日夜两张纸里与笔画反差大的那张。
 */
async function backdrop(image: Sharp, hasAlpha: boolean) {
	const pixel = await image
		.clone()
		.resize(1, 1, { fit: 'fill' })
		.removeAlpha()
		.toColourspace('srgb')
		.raw()
		.toBuffer();
	const average = `#${pixel.toString('hex')}`;
	if (!hasAlpha || (await image.stats()).isOpaque) return average;
	return papers.reduce((a, b) => (contrast(a, average) >= contrast(b, average) ? a : b));
}

/** 上次构建留下的派生图。清单读不出来、文件不齐都当没有，重新生成。 */
function cachedAsset(manifest: string, directory: string) {
	try {
		const asset: ImageAsset = JSON.parse(readFileSync(manifest, 'utf8'));
		if (filesOf(asset).every((name) => existsSync(join(directory, name)))) return asset;
	} catch {}
}

export async function deriveImage(bytes: Buffer, directory: string): Promise<ImageAsset> {
	const settings = [widths, motionWidths, quality, papers, sharp.versions, maxSide, 4];
	const key = digest(JSON.stringify([digest(bytes), settings]));
	const manifest = join(directory, `${key}.json`);
	const cached = cachedAsset(manifest, directory);
	if (cached) return cached;
	const image = sharp(bytes, { limitInputPixels: maxImagePixels }).autoOrient();
	const { autoOrient, hasAlpha, delay = [] } = await image.metadata();
	const { width } = autoOrient;
	const placeholder = await backdrop(image, hasAlpha);
	async function encode(source: Sharp, format: keyof typeof quality) {
		const { data, info } = await source
			.toFormat(format, { quality: quality[format] })
			.toBuffer({ resolveWithObject: true });
		const name = `${digest(data).slice(0, 24)}-${info.width}.${format}`;
		await save(join(directory, name), data);
		return { src: urls.media + name, width: info.width, height: info.height };
	}
	const variants: ImageAsset['variants'] = [];
	for (const size of widths) {
		const resized = image.clone().resize({
			width: size,
			height: maxSide,
			fit: 'inside',
			withoutEnlargement: true,
		});
		const [avif, webp] = await Promise.all([
			encode(resized.clone(), 'avif'),
			encode(resized.clone(), 'webp'),
		]);
		variants.push({ width: webp.width, height: webp.height, avif: avif.src, webp: webp.src });
		// 达到原宽或触及高度上限后，更大的目标档位只会重复当前尺寸。
		if (webp.width === width || webp.height === maxSide || webp.width < size) break;
	}
	const largest = variants.at(-1);
	if (!largest) throw new Error('未生成派生图');
	const motion: { width: number; webp: string }[] = [];
	// AVIF 编不出动画，整段的只有 WebP。
	for (const size of delay.length > 1 ? motionWidths : []) {
		const moving = sharp(bytes, { animated: true, limitInputPixels: maxMotionPixels });
		const file = await encode(moving.resize({ width: size, withoutEnlargement: true }), 'webp');
		motion.push({ width: file.width, webp: file.src });
		if (width <= size) break;
	}
	const asset: ImageAsset = {
		width: largest.width,
		height: largest.height,
		src: motion.at(-1)?.webp ?? largest.webp,
		placeholder,
		variants,
		...(motion.length > 0 && { motion }),
	};
	await save(manifest, JSON.stringify(asset));
	return asset;
}

/** 媒体库的原图。服务端说没有这个文件时给空，别的失败照常抛出，免得网络抖一下就发出缺图的站。 */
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
	if (response.status === 404) return null;
	if (!response.ok) throw new Error(`下载媒体失败：${item.id} HTTP ${response.status}`);
	const bytes = Buffer.from(await response.arrayBuffer());
	if (digest(bytes) !== item.sha256) throw new Error(`媒体 ${item.id} 的内容与快照不符`);
	await save(file, bytes);
	return bytes;
}

export async function publishImages(snapshot: Pick<ExportSnapshot, 'media'>, base?: string) {
	const directory = join(cache, 'variants');
	const target = join(output, urls.media);
	mkdirSync(target, { recursive: true });
	const records: ImageRecord[] = [];
	for (const item of snapshot.media) {
		const bytes = await original(item, base);
		if (!bytes) {
			console.warn(`媒体库里的 ${item.filename}（${item.id}）取不到文件，引用它的地方按没有图处理`);
			continue;
		}
		const asset = await deriveImage(bytes, directory).catch((cause) => {
			throw new Error(
				`生成派生图失败：${item.id}（${item.filename}，${item.width} × ${item.height}）`,
				{ cause },
			);
		});
		for (const name of filesOf(asset)) copyFileSync(join(directory, name), join(target, name));
		records.push({ id: item.id, path: item.path, asset });
	}
	return records;
}
