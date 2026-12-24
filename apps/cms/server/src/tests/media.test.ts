import { existsSync, mkdirSync, readdirSync, rmdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setImmediate } from 'node:timers/promises';
import * as contract from '@bakablog/contract';
import sharp from 'sharp';
import { expect, it, vi } from 'vitest';
import {
	draft,
	type Fixture,
	failure,
	fixture,
	monochromePng,
	picture,
	success,
} from './fixture.ts';

function upload(f: Fixture, label: number, name?: string) {
	return success(
		contract.mediaSchema,
		f.request('mediaUpload', { form: picture(label, name) }),
		201,
	);
}
// 四个 2×3 的实图样本与单像素 GIF 一起覆盖契约支持的格式。
const samples = {
	'image/png':
		'iVBORw0KGgoAAAANSUhEUgAAAAIAAAADCAIAAAA2iEnWAAAAFElEQVR42mPUCa5jYGBgYmBgQFAAEskBA0NQ2fAAAAAASUVORK5CYII=',
	'image/jpeg':
		'/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAADAAIDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAABf/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AIsAyLf/2Q==',
	'image/webp': 'UklGRjQAAABXRUJQVlA4ICgAAACQAQCdASoCAAMAAUAmJZACdLoAA5gA/vLrf+4Mz6uxw/dGxdbROAAA',
	'image/avif':
		'AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAADrbWV0YQAAAAAAAAAhaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAAAAAAAOcGl0bQAAAAAAAQAAAB5pbG9jAAAAAEQAAAEAAQAAAAEAAAETAAAAKQAAAChpaW5mAAAAAAABAAAAGmluZmUCAAAAAAEAAGF2MDFDb2xvcgAAAABqaXBycAAAAEtpcGNvAAAAFGlzcGUAAAAAAAAAAgAAAAMAAAAQcGl4aQAAAAADCAgIAAAADGF2MUOBAAwAAAAAE2NvbHJuY2x4AAEADQAGgAAAABdpcG1hAAAAAAAAAAEAAQQBAoMEAAAAMW1kYXQSAAoIGABzRAQ0GhAyGxTHh4ZlAgggnlAAAABIWtlc1jIqYYpTdPW3gA==',
};
it.each(Object.entries(samples))('识别真实 %s 图片的尺寸和类型', async (mime, sample) => {
	const f = await fixture();
	await f.login();
	const form = new FormData();
	form.append(
		'file',
		new Blob([Buffer.from(sample, 'base64')], { type: 'text/plain' }),
		'unknown.txt',
	);
	const record = await success(contract.mediaSchema, f.request('mediaUpload', { form }), 201);
	expect(record).toMatchObject({ mime, width: 2, height: 3 });
});
it('不收的格式说清收哪几种，iPhone 的 HEIC 照片说怎么办', async () => {
	const f = await fixture();
	await f.login();
	const refusal = async (head: string) => {
		const form = new FormData();
		form.append('file', new Blob([Buffer.from(head.padEnd(64, '\0'), 'latin1')]), 'IMG_1.jpg');
		return (await failure(f.request('mediaUpload', { form }), 400, 'invalid_input')).fields?.file;
	};
	const { heic, other } = contract.refusedImage;
	expect(await refusal('\0\0\0\x18ftypheic\0\0\0\0mif1heic')).toBe(heic);
	expect(await refusal('\0\0\0\x18ftypmif1\0\0\0\0mif1miaf')).toBe(heic);
	expect(await refusal('\0\0\0\x18ftypmp42\0\0\0\0isommp42')).toBe(other);
	expect(await refusal('%PDF-1.7')).toBe(other);
});
it('按 EXIF 方向入库，重传同一照片时修正历史尺寸并保留原记录', async () => {
	const f = await fixture();
	await f.login();
	const bytes = await sharp({ create: { width: 840, height: 420, channels: 3, background: 'red' } })
		.withMetadata({ orientation: 6 })
		.jpeg()
		.toBuffer();
	const send = (name: string) => {
		const form = new FormData();
		form.append('file', new Blob([new Uint8Array(bytes)]), name);
		return success(contract.mediaSchema, f.request('mediaUpload', { form }), 201);
	};
	const first = await send('原图.jpg');
	expect(first).toMatchObject({ width: 420, height: 840 });
	f.db
		.prepare('UPDATE media SET data=? WHERE id=?')
		.run(JSON.stringify({ ...first, width: 840, height: 420 }), first.id);
	expect(await send('重传.jpg')).toEqual(first);
	expect((await success(contract.mediaListResponseSchema, f.request('mediaList'))).items).toEqual([
		first,
	]);
	expect(readdirSync(f.mediaDir)).toEqual([first.id]);
});

it('按文件头识别与内容去重，路径穿越文件名不能决定磁盘位置', async () => {
	const f = await fixture();
	await f.login();
	const [img, other] = await Promise.all([
		upload(f, 1, '../../folder\\危险:名字.exe'),
		upload(f, 1, '../../folder\\危险:名字.exe'),
	]);
	expect(other.id).toBe(img.id);
	expect(img.mime).toBe('image/gif');
	expect(img).toMatchObject({ width: 1, height: 1 });
	expect(img.filename).toBe('危险-名字.gif');
	expect((await upload(f, 1, '第二次.png')).id).toBe(img.id);
	expect(readdirSync(f.mediaDir)).toEqual([img.id]);
	// 编码不对的名字解出来是乱码，不拿它当文件名。
	const garbled = await upload(f, 2, '\uFFFD\uFFFDƬ.gif');
	expect(garbled.filename).toBe('image.gif');
	expect((await f.request('mediaDelete', { params: { id: garbled.id } })).status).toBe(204);
	await setImmediate();
	expect(img.path).toBe(contract.buildPath('mediaFile', { id: img.id, filename: img.filename }));
	const res = await f.app.request(img.path);
	expect(res.status).toBe(200);
	expect(res.headers.get('Content-Type')).toBe('image/gif');
	expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
	expect(res.headers.get('Cache-Control')).toContain('immutable');
	const returned = Buffer.from(await res.arrayBuffer());
	const original = picture(1).get('file') as File;
	expect(returned).toEqual(Buffer.from(await original.arrayBuffer()));
	await failure(
		f.request('mediaFile', { params: { id: img.id, filename: '../elsewhere' } }),
		404,
		'not_found',
	);
	await failure(
		f.request('mediaFile', { params: { id: '../elsewhere', filename: img.filename } }),
		404,
		'not_found',
	);
	expect((await success(contract.mediaListResponseSchema, f.request('mediaList'))).total).toBe(1);
	expect((await f.request('mediaDelete', { params: { id: img.id } })).status).toBe(204);
	await setImmediate();
	expect(readdirSync(f.mediaDir)).toEqual([]);
	await failure(f.app.request(img.path), 404, 'not_found');
});
it('拒绝伪装图片、损坏图片、未知表单字段、重复文件和实际超限文件', async () => {
	const f = await fixture({ maxUploadBytes: 128 });
	await f.login();
	for (const bytes of [Buffer.from('这是一段普通文本'), Buffer.from('89504e470d0a1a0a', 'hex')]) {
		const form = new FormData();
		form.append('file', new Blob([bytes], { type: 'image/png' }), 'photo.png');
		expect(
			(await failure(f.request('mediaUpload', { form }), 400, 'invalid_input')).fields?.file,
		).toBeTruthy();
	}
	const extra = picture(2);
	extra.append('extra', '未知');
	expect(
		(await failure(f.request('mediaUpload', { form: extra }), 400, 'invalid_input')).fields?.extra,
	).toBeTruthy();
	const twice = picture(3);
	twice.append('file', twice.get('file') as File);
	await failure(f.request('mediaUpload', { form: twice }), 400, 'invalid_input');
	for (const size of [129, 70000]) {
		const form = new FormData();
		form.append('file', new Blob([Buffer.alloc(size)]), 'large.gif');
		await failure(f.request('mediaUpload', { form }), 413, 'payload_too_large');
	}
	expect(readdirSync(f.mediaDir)).toEqual([]);
});
it('快照只导出当前公开版本的内容及其引用，管理端删除检查也涵盖草稿及修订', async () => {
	const f = await fixture();
	await f.login();
	const [cover, body, avatar, aboutImage, privateImage, oldImage, unused] = await Promise.all([
		upload(f, 1),
		upload(f, 2),
		upload(f, 5),
		upload(f, 6),
		upload(f, 7),
		upload(f, 8),
		upload(f, 9),
	]);
	const ref = (m: contract.Media) => ({ mediaId: m.id, alt: '说明' });
	const makePost = (data: unknown) =>
		success(contract.postSchema, f.request('postCreate', { data }), 201);
	const pub = await makePost({
		...draft,
		title: '公开文章',
		body: oldImage.path,
		cover: ref(cover),
	});
	f.tick(600_001);
	await success(
		contract.postSchema,
		f.request('postUpdate', {
			params: { id: pub.id },
			data: { expectedVersion: 1, body: `![图片](${body.path})` },
		}),
	);
	await success(
		contract.postSchema,
		f.request('postPublish', { data: { expectedVersion: 2 }, params: { id: pub.id } }),
	);
	await makePost({
		...draft,
		title: '秘密文章',
		body: '保密正文',
		cover: ref(privateImage),
	});
	const site = await success(contract.siteSettingsSchema, f.request('siteSettingsGet'));
	await success(
		contract.siteSettingsSchema,
		f.request('siteSettingsUpdate', {
			data: { ...site, author: { ...site.author, avatar: ref(avatar) } },
		}),
	);
	await success(
		contract.aboutSchema,
		f.request('aboutUpdate', {
			data: {
				expectedVersion: 1,
				body: `<img src="${aboutImage.path}">`,
			},
		}),
	);
	const auth = `Bearer ${(await f.token(['site:build'])).token}`;
	const snapshot = await success(
		contract.exportSnapshotSchema,
		f.request('exportSnapshot', { auth }),
	);
	expect(snapshot.posts.map((p) => p.id)).toEqual([pub.id]);
	expect(snapshot.media.map((m) => m.id).sort()).toEqual(
		[cover, body, avatar, aboutImage].map((m) => m.id).sort(),
	);
	for (const secret of ['秘密', '保密正文', privateImage.path, oldImage.path, unused.path])
		expect(JSON.stringify(snapshot)).not.toContain(secret);
	for (const [item, owner] of [
		[cover, '还有地方在用这张图：《公开文章》'],
		[body, '还有地方在用这张图：《公开文章》'],
		[privateImage, '还有地方在用这张图：《秘密文章》'],
		[oldImage, '历史版本里还有这张图：《公开文章》'],
		[avatar, '还有地方在用这张图：作者头像'],
		[aboutImage, '还有地方在用这张图：关于页'],
	] as const) {
		const params = { id: item.id };
		const refused = await failure(f.request('mediaDelete', { params }), 409, 'conflict');
		expect(refused.message).toBe(owner);
		// 说了照删也只对历史版本有效，现在就在用的仍删不掉。
		if (item !== oldImage)
			await failure(
				f.request('mediaDelete', { params, query: '?history=ignore' }),
				409,
				'conflict',
			);
	}
	await failure(
		f.request('mediaDelete', { params: { id: oldImage.id }, query: '?history=1' }),
		400,
		'invalid_input',
	);
	await success(contract.postSchema, f.request('postUnpublish', { params: { id: pub.id } }));
	const after = await success(contract.exportSnapshotSchema, f.request('exportSnapshot'));
	expect(after.posts).toEqual([]);
	expect(after.media.map((m) => m.id).sort()).toEqual([avatar.id, aboutImage.id].sort());
	expect((await f.request('mediaDelete', { params: { id: unused.id } })).status).toBe(204);
});

it.each([
	['引用式定义', (path: string) => `![山][山]\n\n[山]:${path}`],
	['字符引用', (path: string) => `![图](&#47;${path.slice(1)})`],
] as const)(
	'%s保护正文媒体，进入快照且从未使用列表排除，只剩历史版本时说了照删才删',
	async (_, body) => {
		const f = await fixture();
		await f.login();
		const image = await upload(f, 1);
		const post = await success(
			contract.postSchema,
			f.request('postCreate', { data: { ...draft, body: body(image.path) } }),
			201,
		);
		const params = { id: post.id },
			media = { id: image.id };
		await success(
			contract.postSchema,
			f.request('postPublish', { data: { expectedVersion: 1 }, params }),
		);
		await failure(f.request('mediaDelete', { params: media }), 409, 'conflict');
		expect(
			(await success(contract.exportSnapshotSchema, f.request('exportSnapshot'))).media,
		).toEqual([image]);
		expect(
			(await success(contract.mediaUsageResponseSchema, f.request('mediaUsage', { params: media })))
				.items,
		).toEqual([{ kind: 'post', id: post.id, label: post.title, trashed: false }]);
		await success(
			contract.postSchema,
			f.request('postUpdate', { params, data: { expectedVersion: 2, body: '新正文' } }),
		);
		expect(
			(
				await success(
					contract.mediaListResponseSchema,
					f.request('mediaList', { query: '?usage=unused' }),
				)
			).items,
		).toEqual([]);
		await failure(f.request('mediaDelete', { params: media }), 409, 'conflict');
		expect(
			(await f.request('mediaDelete', { params: media, query: '?history=ignore' })).status,
		).toBe(204);
		await failure(f.app.request(image.path), 404, 'not_found');
		// 历史版本原样留着；已发布的文章恢复不到缺图的那一版。
		const { items } = await success(
			contract.postRevisionListResponseSchema,
			f.request('postRevisionList', { params }),
		);
		const revision = { ...params, revisionId: items.at(-1)?.id ?? '' };
		expect(
			(
				await success(
					contract.postRevisionSchema,
					f.request('postRevisionGet', { params: revision }),
				)
			).body,
		).toBe(body(image.path));
		await failure(
			f.request('postRevisionRestore', { params: revision, data: { expectedVersion: 3 } }),
			400,
			'invalid_input',
		);
	},
);

it('媒体元数据已删除时返回 204，文件清理失败保留标记与脱敏日志供重启回收', async () => {
	const logger = { error: vi.fn() };
	const f = await fixture({}, { logger });
	await f.login();
	const img = await upload(f, 1);
	const path = join(f.mediaDir, img.id);
	rmSync(path);
	mkdirSync(path);
	expect((await f.request('mediaDelete', { params: { id: img.id } })).status).toBe(204);
	await failure(f.app.request(img.path), 404, 'not_found');
	const marks = () => f.db.prepare('SELECT id FROM file_cleanup').all();
	expect(marks()).toEqual([{ id: img.id }]);
	expect(logger.error).not.toHaveBeenCalled();
	await setImmediate();
	expect(logger.error).toHaveBeenCalledTimes(1);
	expect(JSON.stringify(logger.error.mock.calls)).not.toContain(img.id);
	await f.restart();
	expect(marks()).toEqual([{ id: img.id }]);
	rmdirSync(path);
	writeFileSync(path, '待回收文件');
	await f.restart();
	expect(marks()).toEqual([]);
	expect(existsSync(path)).toBe(false);
});

it('管理上传在解码和落盘前拒绝超过像素上限的小文件', async () => {
	const f = await fixture();
	await f.login();
	const form = new FormData();
	form.append('file', new Blob([monochromePng()]), '大图.png');
	const error = await failure(f.request('mediaUpload', { form }), 400, 'invalid_input');
	expect(error.fields?.file).toContain(`最多 ${contract.maxImagePixels} 像素`);
	expect(readdirSync(f.mediaDir)).toEqual([]);
});

it('元数据已经超限时不尝试解码，错误分类不依赖解码器措辞', async () => {
	const f = await fixture();
	await f.login();
	const bytes = monochromePng();
	const metadata = await sharp(bytes, { limitInputPixels: false }).metadata();
	using header = vi.spyOn(sharp.prototype, 'metadata').mockResolvedValueOnce(metadata);
	using decode = vi.spyOn(sharp.prototype, 'toBuffer').mockRejectedValueOnce(new Error('解码失败'));
	const form = new FormData();
	form.append('file', new Blob([bytes]), '超限.png');
	const error = await failure(f.request('mediaUpload', { form }), 400, 'invalid_input');
	expect(header).toHaveBeenCalledOnce();
	expect(decode).not.toHaveBeenCalled();
	expect(error.fields?.file).toContain('图片像素超过上限');
});

it('即使读到的尺寸偏小，实际解码仍受像素硬上限保护', async () => {
	const f = await fixture();
	await f.login();
	const small = await sharp(monochromePng(2, 3)).metadata();
	using header = vi.spyOn(sharp.prototype, 'metadata').mockResolvedValueOnce(small);
	const form = new FormData();
	form.append('file', new Blob([monochromePng()]), '大图.png');
	const error = await failure(f.request('mediaUpload', { form }), 400, 'invalid_input');
	expect(header).toHaveBeenCalledOnce();
	expect(error.fields?.file).toBe('图片损坏或无法解码');
	expect(readdirSync(f.mediaDir)).toEqual([]);
});

it('恰好达到上限的真实图片仍能上传', async () => {
	const f = await fixture();
	await f.login();
	const form = new FormData();
	form.append('file', new Blob([monochromePng(8000, 8000)]), '边界.png');
	const item = await success(contract.mediaSchema, f.request('mediaUpload', { form }), 201);
	expect(item.width * item.height).toBe(contract.maxImagePixels);
});

/** 几帧一模一样的小方块铺在指定大小的画布上，文件很小，解码后可以很大。 */
function gif(width: number, height: number, frames: number) {
	const head = Buffer.from('474946383961000000008000001122330000ff', 'hex');
	head.writeUInt16LE(width, 6);
	head.writeUInt16LE(height, 8);
	const frame = Buffer.from('21f90400060000002c0000000001000100000202440100', 'hex');
	return Buffer.concat([head, ...Array(frames).fill(frame), Buffer.from('3b', 'hex')]);
}

it('动图按每一帧检查：太大的、后面的帧坏了的都不收', async () => {
	const f = await fixture();
	await f.login();
	function upload(bytes: ReturnType<typeof gif>) {
		const form = new FormData();
		form.append('file', new Blob([bytes]), '浪.gif');
		return f.request('mediaUpload', { form });
	}
	const item = await success(contract.mediaSchema, upload(gif(40, 30, 3)), 201);
	expect(item).toMatchObject({ mime: 'image/gif', width: 40, height: 30 });
	const huge = await failure(upload(gif(2000, 2000, 300)), 400, 'invalid_input');
	expect(huge.fields?.file).toContain('动图太大');
	const broken = gif(40, 30, 3);
	broken.subarray(-4, -2).fill(0xff);
	const error = await failure(upload(broken), 400, 'invalid_input');
	expect(error.fields?.file).toBe('图片损坏或无法解码');
	expect(readdirSync(f.mediaDir)).toEqual([item.id]);
});
