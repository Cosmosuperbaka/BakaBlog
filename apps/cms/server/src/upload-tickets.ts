import { createHash } from 'node:crypto';
import { type ApiToken, buildPath, type McpUploadTicket } from '@bakablog/contract';
import type { Dependencies } from './deps.ts';
import { ApiError } from './errors.ts';

const lifetime = 15 * 60 * 1000;
const digest = (value: string) => createHash('sha256').update(value).digest('hex');

/**
 * Agent 传照片用的短时地址。照片写成 base64 有上百万字，模型抄不完；令牌配在客户端里，也不该让模型去找。
 * 所以给它一个只能传图、很快失效的地址，由命令行把文件直接送来。
 */
export function uploadTickets({ db, config, now, randomBytes }: Dependencies) {
	return {
		issue(token: ApiToken): McpUploadTicket {
			const ticket = randomBytes(32).toString('base64url');
			const time = now().getTime();
			const expires = Math.min(
				time + lifetime,
				token.expiresAt ? Date.parse(token.expiresAt) : Infinity,
			);
			db.prepare('DELETE FROM upload_tickets WHERE expires_at<=?').run(time);
			db.prepare('INSERT INTO upload_tickets VALUES(?,?,?)').run(digest(ticket), token.id, expires);
			const url = new URL(buildPath('mediaReceive', { ticket }), config.origin).href;
			return {
				url,
				// Windows 上的 curl 按系统编码送文件名，中文名到这边就成了乱码，所以另起一个英文名。
				command: `curl -F "file=@图片路径;filename=英文名.jpg" "${url}"`,
				expiresAt: new Date(expires).toISOString(),
			};
		},
		/** 地址还有效时，返回申请它的令牌叫什么。 */
		holder(ticket: string) {
			const row = db
				.prepare(`SELECT tokens.data->>'name' AS name FROM upload_tickets
					JOIN tokens ON tokens.id=token_id WHERE upload_tickets.digest=? AND expires_at>?`)
				.get(digest(ticket), now().getTime());
			if (!row) throw new ApiError('unauthenticated', '上传地址无效或已经过期，请重新申请');
			return String(row.name);
		},
	};
}
