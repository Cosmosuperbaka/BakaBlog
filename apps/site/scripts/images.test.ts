import { mkdtempSync, readFileSync, rmSync, statSync, unlinkSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { crc32 } from 'node:zlib';
import sharp from 'sharp';
import { afterAll, expect, it } from 'vitest';
import { digest } from './files.ts';
import { deriveImage } from './images.ts';

const directory = mkdtempSync(join(tmpdir(), 'site-variants-'));
afterAll(() => rmSync(directory, { recursive: true, force: true }));

function example(background: string) {
	return sharp({ create: { width: 720, height: 360, channels: 3, background } })
		.withExif({
			IFD0: { Model: 'Camera' },
			IFD2: {
				LensModel: 'Lens',
				FocalLength: '23/1',
				FNumber: '28/10',
				ExposureTime: '1/125',
				ISOSpeedRatings: '400',
				DateTimeOriginal: '2026:11:23 09:40:00',
			},
			IFD3: {
				GPSLatitudeRef: 'N',
				GPSLatitude: '10/1 20/1 30/1',
				GPSLongitudeRef: 'E',
				GPSLongitude: '20/1 30/1 40/1',
			},
		})
		.jpeg()
		.toBuffer();
}

it('只从相册摘取七项参数；各档双格式不过采样，散列对应实际字节，元数据不发布', async () => {
	const bytes = await example('#224466');
	const { asset, camera } = await deriveImage(bytes, directory, true);
	expect(camera).toEqual({
		model: 'Camera',
		lens: 'Lens',
		focalLength: 23,
		aperture: 2.8,
		exposureSeconds: 1 / 125,
		iso: 400,
		takenAt: '2026:11:23 09:40:00',
	});
	expect((await deriveImage(bytes, directory, false)).camera).toBeUndefined();
	expect(asset.variants.map(({ width }) => width)).toEqual([480, 720]);
	expect(asset.placeholder).toMatch(/^#[a-f0-9]{6}$/);
	expect(JSON.stringify({ asset, camera })).not.toMatch(/gps|latitude|longitude/i);
	for (const variant of asset.variants) {
		for (const format of ['webp', 'avif'] as const) {
			const file = basename(variant[format]);
			const output = readFileSync(join(directory, file));
			expect(file).toBe(`${digest(output).slice(0, 24)}-${variant.width}.${format}`);
			const meta = await sharp(output).metadata();
			expect(meta).toMatchObject({
				width: variant.width,
				height: variant.height,
				format: format === 'avif' ? 'heif' : 'webp',
			});
			expect([meta.exif, meta.iptc, meta.xmp, meta.icc]).toEqual([
				undefined,
				undefined,
				undefined,
				undefined,
			]);
		}
	}
});

it('同内容再次构建不重写；缺档可恢复，像素改变会换地址', async () => {
	const bytes = await example('#114499');
	const { asset } = await deriveImage(bytes, directory, false);
	const file = join(directory, basename(asset.src));
	utimesSync(file, 1, 1);
	const previous = statSync(file).mtimeMs;
	expect((await deriveImage(bytes, directory, true)).asset).toEqual(asset);
	expect(statSync(file).mtimeMs).toBe(previous);
	unlinkSync(file);
	await deriveImage(bytes, directory, false);
	expect(statSync(file).size).toBeGreaterThan(0);
	expect((await deriveImage(await example('#884411'), directory, false)).asset.src).not.toBe(
		asset.src,
	);
});

it('小竖图先按方向纠正尺寸，再按实际像素收尾', async () => {
	const bytes = await sharp({ create: { width: 180, height: 120, channels: 3, background: 'red' } })
		.withMetadata({ orientation: 6 })
		.jpeg()
		.toBuffer();
	const { asset } = await deriveImage(bytes, directory, false);
	expect(asset).toMatchObject({ width: 120, height: 180, variants: [{ width: 120, height: 180 }] });
});

it('构建解码时在读取像素前拒绝超过共享上限的图片', async () => {
	const bytes = await sharp({ create: { width: 2, height: 3, channels: 3, background: 'red' } })
		.png()
		.toBuffer();
	bytes.writeUInt32BE(8001, 16);
	bytes.writeUInt32BE(8000, 20);
	bytes.writeUInt32BE(crc32(bytes.subarray(12, 29)), 29);
	await expect(deriveImage(bytes, directory, false)).rejects.toThrow(/pixel limit/);
});
