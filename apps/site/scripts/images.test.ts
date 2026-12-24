import { once } from 'node:events';
import {
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	unlinkSync,
	utimesSync,
	writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { toHtml } from 'hast-util-to-html';
import sharp from 'sharp';
import { afterAll, expect, it, vi } from 'vitest';
import { picture } from '../src/data/pictures.ts';
import { digest, save } from './files.ts';
import { deriveImage, publishImages } from './images.ts';

const directory = mkdtempSync(join(tmpdir(), 'site-variants-'));
afterAll(() => rmSync(directory, { recursive: true, force: true }));

vi.mock(import('./files.ts'), async (original) => ({
	...(await original()),
	get cache() {
		return directory;
	},
	get output() {
		return join(directory, 'public');
	},
}));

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

it('各档双格式不过采样，散列对应实际字节，元数据不发布', async () => {
	const bytes = await example('#224466');
	const asset = await deriveImage(bytes, directory);
	expect(asset.variants.map(({ width }) => width)).toEqual([480, 720]);
	expect(asset.placeholder).toMatch(/^#[a-f0-9]{6}$/);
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
	const asset = await deriveImage(bytes, directory);
	const file = join(directory, basename(asset.src));
	utimesSync(file, 1, 1);
	const previous = statSync(file).mtimeMs;
	expect(await deriveImage(bytes, directory)).toEqual(asset);
	expect(statSync(file).mtimeMs).toBe(previous);
	unlinkSync(file);
	await deriveImage(bytes, directory);
	expect(statSync(file).size).toBeGreaterThan(0);
	expect((await deriveImage(await example('#884411'), directory)).src).not.toBe(asset.src);
});

it('清单写坏了当没有，重新生成', async () => {
	const bytes = await example('#335577');
	const asset = await deriveImage(bytes, directory);
	for (const name of readdirSync(directory))
		if (name.endsWith('.json')) writeFileSync(join(directory, name), '{"src":');
	expect(await deriveImage(bytes, directory)).toEqual(asset);
});

it.each([
	['深色线稿垫亮纸', '#101010', '#f4efe6'],
	['朱红线稿垫亮纸', '#bf0000', '#f4efe6'],
	['白色线稿垫暗纸', '#ffffff', '#181612'],
])('透明的图不拿笔画的颜色铺底：%s', async (_, stroke, expected) => {
	const line = await sharp({ create: { width: 40, height: 4, channels: 3, background: stroke } })
		.png()
		.toBuffer();
	const bytes = await sharp({
		create: { width: 60, height: 60, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
	})
		.composite([{ input: line }])
		.png()
		.toBuffer();
	expect((await deriveImage(bytes, directory)).placeholder).toBe(expected);
	// 带透明通道却没有一处真的透明的图，照旧用自己的主色。
	const solid = await sharp({
		create: { width: 8, height: 8, channels: 4, background: stroke },
	})
		.png()
		.toBuffer();
	expect((await deriveImage(solid, directory)).placeholder).toBe(stroke);
});

it('会动的图另出整段的动画，各帧间隔不变；第一帧照常出两种格式', async () => {
	const pages = await Promise.all(
		['#224466', '#884411', '#335577'].map((background) =>
			sharp({ create: { width: 600, height: 300, channels: 3, background } })
				.png()
				.toBuffer(),
		),
	);
	const bytes = await sharp(pages, { join: { animated: true } })
		.gif({ delay: [40, 80, 120], loop: 2 })
		.toBuffer();
	const asset = await deriveImage(bytes, directory);
	expect(asset.variants.map(({ width }) => width)).toEqual([480, 600]);
	expect(asset.motion?.map(({ width }) => width)).toEqual([480, 600]);
	expect(asset.src).toBe(asset.motion?.[1]?.webp);
	// 按路径读会一直占着文件，后面就删不掉了。
	const read = (url = '') => sharp(readFileSync(join(directory, basename(url)))).metadata();
	for (const { webp, width } of asset.motion ?? [])
		expect(await read(webp)).toMatchObject({
			width,
			height: width / 2,
			pages: 3,
			delay: [40, 80, 120],
			loop: 2,
		});
	const [still] = asset.variants;
	expect((await read(still?.webp)).pages).toBeUndefined();
	// 缓存里少了动画的那一份也要重做。
	const file = join(directory, basename(asset.src));
	unlinkSync(file);
	expect(await deriveImage(bytes, directory)).toEqual(asset);
	expect(statSync(file).size).toBeGreaterThan(0);
	expect((await deriveImage(await example('#224466'), directory)).motion).toBeUndefined();
});

it('小竖图先按方向纠正尺寸，再按实际像素收尾', async () => {
	const bytes = await sharp({ create: { width: 180, height: 120, channels: 3, background: 'red' } })
		.withMetadata({ orientation: 6 })
		.jpeg()
		.toBuffer();
	const asset = await deriveImage(bytes, directory);
	expect(asset).toMatchObject({ width: 120, height: 180, variants: [{ width: 120, height: 180 }] });
});

it.each([
	[480, 437],
	[500, 455],
])(
	'宽 %i 的长截图按实际尺寸合并档位，双格式与 srcset 一致',
	async (width, actual) => {
		const bytes = await sharp({ create: { width, height: 18000, channels: 3, background: 'red' } })
			.png()
			.toBuffer();
		const asset = await deriveImage(bytes, directory);
		const size = { width: actual, height: 16383 };
		expect(asset).toMatchObject({ ...size, variants: [size] });
		const [variant] = asset.variants;
		if (!variant) throw new Error('未生成派生图');
		const html = toHtml(picture({}, asset));
		for (const format of ['avif', 'webp'] as const) {
			const src = variant[format];
			expect(src.endsWith(`-${actual}.${format}`)).toBe(true);
			expect(html).toContain(`srcset="${src} ${actual}w"`);
			const output = readFileSync(join(directory, basename(src)));
			expect(await sharp(output).metadata()).toMatchObject(size);
		}
	},
	20000,
);

it.each([
	['超限', 8001, 8000],
	['损坏', 2, 3],
] as const)('构建拒绝%s媒体时报告快照中的标识、文件名和尺寸', async (kind, width, height) => {
	const bytes = await sharp({ create: { width, height, channels: 3, background: 'black' } })
		.toColourspace('b-w')
		.png()
		.toBuffer();
	const data = kind === '损坏' ? bytes.subarray(0, 42) : bytes;
	const id = 'legacy';
	const filename = '旧图.png';
	await save(join(directory, 'examples', id, filename), data);
	const item = {
		id,
		filename,
		width,
		height,
		size: data.length,
		mime: 'image/png' as const,
		sha256: digest(data),
		path: `/media/${id}/${filename}`,
		createdAt: '2026-01-01T00:00:00Z',
	};
	await expect(publishImages({ media: [item] })).rejects.toMatchObject({
		message: expect.stringContaining(`${id}（${filename}，${width} × ${height}）`),
		cause: expect.any(Error),
	});
});

it.each([404, 403])('媒体库回 %i：确实没有的图跳过并说明，别的失败仍然中断构建', async (status) => {
	const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
	const server = createServer((_, response) => response.writeHead(status).end());
	server.listen(0, '127.0.0.1');
	await once(server, 'listening');
	const item = {
		id: 'gone',
		filename: '海.png',
		width: 2,
		height: 3,
		size: 9,
		mime: 'image/png' as const,
		sha256: digest('gone'),
		path: '/media/gone/海.png',
		createdAt: '2026-01-01T00:00:00Z',
	};
	try {
		const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
		const result = publishImages({ media: [item] }, base);
		if (status === 404) {
			expect(await result).toEqual([]);
			expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('海.png'));
		} else await expect(result).rejects.toThrow('HTTP 403');
	} finally {
		server.close();
		warn.mockRestore();
	}
});
