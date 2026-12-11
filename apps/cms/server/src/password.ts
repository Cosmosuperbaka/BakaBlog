import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);

export async function hashPassword(password: string) {
	const salt = randomBytes(16).toString('hex');
	const key = (await derive(password, salt, 64)) as Buffer;
	return `scrypt$${salt}$${key.toString('hex')}`;
}

export function passwordParts(hash: string) {
	const [, salt, key] = /^scrypt\$([0-9a-f]{32})\$([0-9a-f]{128})$/.exec(hash) ?? [];
	if (!salt || !key) throw new Error('管理员密码哈希格式有误');
	return { salt, key: Buffer.from(key, 'hex') };
}

export async function verifyPassword(password: string, hash: string) {
	const { salt, key } = passwordParts(hash);
	return timingSafeEqual(key, (await derive(password, salt, key.length)) as Buffer);
}
