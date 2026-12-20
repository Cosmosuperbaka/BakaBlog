import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterAll, expect, it, vi } from 'vitest';
import { publishAvatars } from './avatars.ts';

const directory = mkdtempSync(join(tmpdir(), 'site-avatars-'));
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

const friend = {
	id: 'wind',
	version: 1,
	name: '南风',
	url: 'https://example.com/wind',
	avatarUrl: 'https://example.com/wind.png',
	description: '拍船。',
	sort: 1,
};

it('头像裁成方形存到本站；对方下线后沿用上次的，没取到过的不挡构建', async () => {
	const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
	const png = await sharp({
		create: { width: 300, height: 200, channels: 3, background: '#a33' },
	})
		.png()
		.toBuffer();
	const online = async () => new Response(new Uint8Array(png));
	const offline = async () => new Response(null, { status: 404 });

	const first = await publishAvatars([friend, { ...friend, id: 'none', avatarUrl: null }], online);
	const url = first.get('wind') ?? '';
	expect([...first.keys()]).toEqual(['wind']);
	expect(url).toMatch(/^\/media\/[a-f0-9]{24}-144\.webp$/u);
	expect(await sharp(readFileSync(join(directory, 'public', url))).metadata()).toMatchObject({
		width: 144,
		height: 144,
	});
	expect(warn).not.toHaveBeenCalled();

	rmSync(join(directory, 'public'), { recursive: true });
	expect((await publishAvatars([friend], offline)).get('wind')).toBe(url);
	expect(existsSync(join(directory, 'public', url))).toBe(true);

	const other = { ...friend, avatarUrl: 'https://example.com/gone.png' };
	expect((await publishAvatars([other], offline)).size).toBe(0);
	const page = async () => new Response('<html>不是图片</html>');
	expect((await publishAvatars([other], page)).size).toBe(0);
	expect(warn).toHaveBeenCalledTimes(3);
});
