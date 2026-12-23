import { mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { create } from 'fontkit';
import fontverter from 'fontverter';
import { afterEach, expect, test, vi } from 'vitest';
import { codePoints, prepareFace, sweepCache, version } from './assets.ts';
import { common, planChunks, points, unicodeRange } from './charset.ts';
import { type Face, faces } from './faces.ts';
import { checksum, rewriteSfnt, roleNames } from './sfnt.ts';
import { atomicFile, digest, ensureSource, sourcePath } from './sources.ts';

const temporary: string[] = [];
async function temp() {
	const path = await mkdtemp(join(tmpdir(), 'baka-fonts-'));
	temporary.push(path);
	return path;
}
afterEach(async () => {
	vi.restoreAllMocks();
	vi.useRealTimers();
	for (const path of temporary.splice(0)) await rm(path, { recursive: true, force: true });
});
const mono = faces.find((face) => face.id === 'mono-400') as Face;
const data = Buffer.from('测试字体下载');
const fixture: Face = {
	...mono,
	source: 'fixture.ttf',
	downloadUrl: 'https://example.com/fixture.ttf',
	sha256: digest(data),
};

test('各字面的校验和、下载与致谢信息齐全，许可证可读取', async () => {
	expect(new Set(faces.map((f) => f.id)).size).toBe(faces.length);
	expect(new Set(faces.map((f) => `${f.family}-${f.weight}-${f.italic}`)).size).toBe(faces.length);
	for (const face of faces) {
		expect(face.sha256).toMatch(/^[a-f0-9]{64}$/);
		expect(face.author.length * face.upstreamName.length).toBeGreaterThan(0);
		expect(new URL(face.projectUrl).hostname).toBe('github.com');
		if (face.downloadUrl) expect(face.downloadUrl.endsWith(`/${face.source}`)).toBe(true);
		expect(
			(await readFile(join(import.meta.dirname, 'licenses', face.licenseFile))).length,
		).toBeGreaterThan(1000);
	}
	for (const face of faces.filter((f) => !f.downloadUrl))
		expect(digest(await readFile(sourcePath(face, ''))), face.id).toBe(face.sha256);
});
test('缓存里的清单或产物坏了，下次构建自己重新生成', async () => {
	const dir = await temp();
	const points = await codePoints(mono, dir);
	const prepared = await prepareFace(mono, dir);
	const [asset] = prepared.assets;
	if (!asset) throw new Error('没有产物');
	const file = join(prepared.dir, asset.name);
	const whole = await readFile(file);
	for (const [path, content] of [
		[file, whole.subarray(0, 100)],
		[file, null],
		[join(prepared.dir, 'index.json'), ''],
		[join(prepared.dir, '../coverage.json'), '[32,'],
	] as const) {
		if (content === null) await rm(path);
		else await writeFile(path, content);
		expect(await prepareFace(mono, dir)).toEqual(prepared);
		expect(await readFile(file)).toEqual(whole);
		expect(await codePoints(mono, dir)).toEqual(points);
	}
});
test('构建时清掉旧版本的产物和换下来的源字体，在用的与正在下载的不动', async () => {
	const dir = await temp();
	const [face] = faces.filter((item) => item.downloadUrl);
	if (!face) throw new Error('没有要下载的字体');
	const kept = [`${version}/a.woff2`, `sources/${face.source}`, 'sources/换下来的.otf.1234.tmp'];
	for (const path of [...kept, 'fonts-v1/a.woff2', 'sources/换下来的.otf', 'sources/旧.ttf']) {
		await mkdir(join(dir, path, '..'), { recursive: true });
		await writeFile(join(dir, path), '');
	}
	await sweepCache(dir);
	const left = await readdir(dir, { recursive: true, withFileTypes: true });
	const files = left.filter((entry) => entry.isFile()).map((entry) => entry.name);
	expect(files.sort()).toEqual(kept.map((path) => path.split('/')[1]).sort());
	await expect(sweepCache(join(dir, '还没有缓存'))).resolves.toBeUndefined();
});
test('目标被别的进程占着时隔一会儿再改名，别的错误马上抛出', async () => {
	const dir = await temp();
	const path = join(dir, 'font');
	const write = (temporary: string) => writeFile(temporary, '新');
	const wait = vi.fn(async () => {});
	const refused = (code: string) => Object.assign(new Error(code), { code });
	const replace = vi
		.fn(rename)
		.mockRejectedValueOnce(refused('EPERM'))
		.mockRejectedValueOnce(refused('EBUSY'));
	await atomicFile(path, write, { replace, wait });
	expect(await readFile(path, 'utf8')).toBe('新');
	expect(wait.mock.calls).toEqual([[20], [40]]);
	replace.mockReset().mockRejectedValue(refused('EPERM'));
	await expect(atomicFile(path, write, { replace, wait })).rejects.toThrow('EPERM');
	expect(replace).toHaveBeenCalledTimes(7);
	replace.mockReset().mockRejectedValue(refused('ENOSPC'));
	await expect(atomicFile(path, write, { replace, wait })).rejects.toThrow('ENOSPC');
	expect(replace).toHaveBeenCalledTimes(1);
	expect(await readdir(dir)).toEqual(['font']);
});
test('空缓存下载、校验、替换损坏文件，命中时跳过下载', async () => {
	const dir = await temp();
	const fetcher = vi.fn(async () => new Response(data));
	await Promise.all([ensureSource(fixture, dir, fetcher), ensureSource(fixture, dir, fetcher)]);
	const file = sourcePath(fixture, dir);
	expect(await readFile(file)).toEqual(data);
	await ensureSource(fixture, dir, fetcher);
	expect(fetcher).toHaveBeenCalledTimes(1);
	await writeFile(file, '旧文件');
	await ensureSource(fixture, dir, fetcher);
	expect(await readFile(file)).toEqual(data);
	expect(await readdir(join(dir, 'sources'))).toEqual([fixture.source]);
});
test('解析错误带源文件名', async () => {
	const dir = await temp();
	await mkdir(join(dir, 'sources'));
	await writeFile(sourcePath(fixture, dir), data);
	await expect(prepareFace(fixture, dir, [65])).rejects.toThrow(fixture.source);
});
const offset = 5;

function interrupted(error = new Error('terminated')) {
	return new Response(
		new ReadableStream<Uint8Array>(
			{
				start(stream) {
					stream.enqueue(data.subarray(0, offset));
				},
				pull() {
					throw error;
				},
			},
			{ highWaterMark: 0 },
		),
	);
}

function remaining(start = offset) {
	return new Response(data.subarray(start), {
		status: 206,
		headers: { 'content-range': `bytes ${start}-${data.length - 1}/${data.length}` },
	});
}

function requestRange(options?: RequestInit) {
	return new Headers(options?.headers).get('range');
}

function downloadClock() {
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
	const timeouts = vi.spyOn(globalThis, 'setTimeout');
	const waitForTimer = (ms: number) =>
		vi.waitFor(() => expect(timeouts).toHaveBeenCalledWith(expect.any(Function), ms));
	return {
		waitForTimer,
		async advance(ms: number) {
			await waitForTimer(ms);
			await vi.advanceTimersByTimeAsync(ms);
		},
		async fire(ms: number) {
			await waitForTimer(ms);
			timeouts.mock.calls.find(([, delay]) => delay === ms)?.[0]();
		},
	};
}

test.each([
	['正确的 206 会续写', () => remaining()],
	['忽略 Range 的 200 会覆盖', () => new Response(data)],
])('下载中断后，%s', async (_, response) => {
	const dir = await temp();
	const clock = downloadClock();
	const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(interrupted());
	fetcher.mockImplementationOnce(async (_, options) => {
		expect(requestRange(options)).toBe(`bytes=${offset}-`);
		return response();
	});
	const download = ensureSource(fixture, dir, fetcher);
	await clock.advance(1000);
	await download;
	expect(fetcher).toHaveBeenCalledTimes(2);
	expect(requestRange(fetcher.mock.calls[0]?.[1])).toBeNull();
	expect(await readFile(sourcePath(fixture, dir))).toEqual(data);
	expect(await readdir(join(dir, 'sources'))).toEqual([fixture.source]);
});

test('206 起点不符时丢弃部分文件，重新请求完整文件', async () => {
	const dir = await temp();
	const clock = downloadClock();
	const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(interrupted());
	fetcher.mockResolvedValueOnce(remaining(offset + 1)).mockResolvedValueOnce(new Response(data));
	const download = ensureSource(fixture, dir, fetcher);
	await clock.advance(1000);
	await clock.advance(2000);
	await download;
	expect(fetcher.mock.calls.map(([, options]) => requestRange(options))).toEqual([
		null,
		`bytes=${offset}-`,
		null,
	]);
	expect(await readFile(sourcePath(fixture, dir))).toEqual(data);
	expect(await readdir(join(dir, 'sources'))).toEqual([fixture.source]);
});

test('等待正文满 30 秒才中止请求，随后从已写入的位置续传', async () => {
	const dir = await temp();
	const clock = downloadClock();
	const firstRead = Promise.withResolvers<ReadableStreamDefaultController<Uint8Array>>();
	const nextRead = Promise.withResolvers<AbortSignal>();
	const cancel = vi.fn();
	const fetcher = vi.fn<typeof fetch>().mockImplementationOnce(async (_, options) => {
		const signal = options?.signal;
		if (!signal) throw new Error('缺少下载超时信号');
		let reads = 0;
		return new Response(
			new ReadableStream<Uint8Array>(
				{
					pull(stream) {
						if (++reads === 1) firstRead.resolve(stream);
						else nextRead.resolve(signal);
					},
					cancel,
				},
				{ highWaterMark: 0 },
			),
		);
	});
	fetcher.mockResolvedValueOnce(remaining());
	const download = ensureSource(fixture, dir, fetcher);
	const stream = await firstRead.promise;
	await vi.advanceTimersByTimeAsync(25_000);
	stream.enqueue(data.subarray(0, offset));
	const signal = await nextRead.promise;
	await vi.advanceTimersByTimeAsync(29_999);
	expect(signal.aborted).toBe(false);
	await vi.advanceTimersByTimeAsync(1);
	expect(signal.reason).toEqual(new Error('下载空闲超时（30 秒）'));
	expect(cancel).toHaveBeenCalledOnce();
	await clock.advance(1000);
	await download;
	expect(requestRange(fetcher.mock.calls[1]?.[1])).toBe(`bytes=${offset}-`);
	expect(await readFile(sourcePath(fixture, dir))).toEqual(data);
	expect(await readdir(join(dir, 'sources'))).toEqual([fixture.source]);
});

test('文件总时限到期后结束退避，不再发请求并清理临时文件', async () => {
	const dir = await temp();
	const clock = downloadClock();
	const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(interrupted());
	const failed = expect(ensureSource(fixture, dir, fetcher)).rejects.toThrow(
		/fixture\.ttf.*已尝试 1 次.*下载总超时（20 分钟）/,
	);
	await clock.waitForTimer(1000);
	await clock.fire(1000 * 60 * 20);
	await failed;
	expect(fetcher).toHaveBeenCalledOnce();
	expect(await readdir(join(dir, 'sources'))).toEqual([]);
});

test('网络重试用尽时报出文件名、尝试次数和最后一个原因，清理部分文件', async () => {
	const dir = await temp();
	const clock = downloadClock();
	const error = new Error('terminated', { cause: new Error('other side closed') });
	const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(interrupted());
	fetcher.mockImplementationOnce(async () => new Response(null, { status: 503 }));
	fetcher.mockRejectedValue(error);
	const failed = expect(ensureSource(fixture, dir, fetcher)).rejects.toThrow(
		/fixture\.ttf.*已尝试 6 次.*terminated.*other side closed/,
	);
	for (const delay of [1000, 2000, 4000, 8000, 16_000]) await clock.advance(delay);
	await failed;
	expect(fetcher).toHaveBeenCalledTimes(6);
	expect(await readdir(join(dir, 'sources'))).toEqual([]);
});

test.each([
	['成功', data],
	['再次失败', Buffer.from('wrong again')],
])('SHA-256 校验失败后从头重下，%s', async (_, second) => {
	const dir = await temp();
	const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response('wrong'));
	fetcher.mockResolvedValueOnce(new Response(second));
	const download = ensureSource(fixture, dir, fetcher);
	if (second === data) {
		await download;
		expect(await readFile(sourcePath(fixture, dir))).toEqual(data);
		expect(await readdir(join(dir, 'sources'))).toEqual([fixture.source]);
	} else {
		await expect(download).rejects.toThrow(
			new RegExp(`fixture\\.ttf.*已尝试 2 次.*SHA-256.*${fixture.sha256}.*${digest(second)}`),
		);
		expect(await readdir(join(dir, 'sources'))).toEqual([]);
	}
	expect(fetcher.mock.calls.map(([, options]) => requestRange(options))).toEqual([null, null]);
});
test('精确范围、常用字分层、扩展区和尾块稳定且无交集', () => {
	expect(common.length).toBe(3500);
	expect(new Set(common).size).toBe(3500);
	expect(unicodeRange(points('AABCDZ𠀀'))).toBe('U+41-44,U+5A,U+20000');
	const ordered = ['A', '한', common[0], common[2500], '觿', '𠀀'].map(
		(c) => String(c).codePointAt(0) as number,
	);
	const chars = ordered.toSorted((a, b) => a - b);
	const plan = planChunks(chars, faces[0] as Face);
	expect(plan.flat()).toEqual(ordered);
	const all = points(common.join(''));
	const chunks = planChunks(all, faces[0] as Face);
	expect(chunks.flat().sort((a, b) => a - b)).toEqual(all);
	expect(planChunks(all, faces[0] as Face)).toEqual(chunks);
});
test('请求码位忽略控制和格式字符，保留可排版的邻近字符', () => {
	const controls = Array.from({ length: 0xa0 }, (_, cp) =>
		cp < 0x20 || cp >= 0x7f ? String.fromCodePoint(cp) : '',
	).join('');
	const formatting =
		'\u00ad\u200b\u200c\u200d\u200e\u200f\u2028\u2029\u202a\u202b\u202c\u202d\u202e' +
		'\u2060\u2061\u2062\u2063\u2064\ufeff';
	expect(
		points(`${controls}${formatting}𠀀 A\u00a0\u00ac\u00ae\u200a\u2010\u2027\u202f\ufe00`),
	).toEqual([0x20, 0x41, 0xa0, 0xac, 0xae, 0x200a, 0x2010, 0x2027, 0x202f, 0xfe00, 0x20000]);
});
test('整份等宽源保留原始文字和版面特性，改名后可读，表目录校验和正确', async () => {
	const raw = await readFile(sourcePath(mono, ''));
	const original = await fontverter.convert(raw, 'sfnt');
	const renamed = rewriteSfnt(original, roleNames(original, mono), mono);
	expect(checksum(renamed)).toBe(0xb1b0afba);
	for (let i = 0; i < renamed.readUInt16BE(4); i++) {
		const p = 12 + i * 16;
		const tag = renamed.toString('latin1', p, p + 4);
		const start = renamed.readUInt32BE(p + 8);
		const table = Buffer.from(renamed.subarray(start, start + renamed.readUInt32BE(p + 12)));
		if (tag === 'head') table.writeUInt32BE(0, 8);
		expect(checksum(table), tag).toBe(renamed.readUInt32BE(p + 4));
		expect(start % 4).toBe(0);
		if (tag === 'name') {
			const ids = Array.from({ length: table.readUInt16BE(2) }, (_, i) =>
				table.readUInt16BE(12 + i * 12),
			);
			expect(ids.every((id) => [0, 1, 2, 4, 5, 6, 13, 14].includes(id))).toBe(true);
		}
	}
	const one = await prepareFace(mono, await temp(), [65]);
	const two = await prepareFace(mono, await temp(), [66]);
	const binary = async (a: typeof one) => readFile(join(a.dir, a.assets[0]?.name ?? ''));
	expect(await binary(one)).toEqual(await binary(two));
	const before = create(raw),
		after = create(await binary(one));
	if (!('characterSet' in before && 'characterSet' in after)) throw Error('预期单字面字体');
	expect(after.familyName).toBe('Baka Mono');
	expect(after.subfamilyName).toBe('Regular');
	expect(after.postscriptName).toBe('BakaMono-Regular');
	expect(after.characterSet).toEqual(before.characterSet);
	expect(after.availableFeatures.sort()).toEqual(before.availableFeatures.sort());
	for (const key of ['copyright', 'version', 'license', 'licenseURL'])
		expect(after.getName(key, 'en')).toEqual(before.getName(key, 'en'));
});
