import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { loginRequestSchema } from '@bakablog/contract';
import { hashPassword } from '../password.ts';

// 交互输入由 readline 管理终端，回显写往空输出。明文不经过命令行参数。
const input = createInterface({
	input: process.stdin,
	terminal: Boolean(process.stdin.isTTY),
	historySize: 0,
	output: new Writable({
		write(_chunk, _encoding, done) {
			done();
		},
	}),
});
try {
	if (process.stdin.isTTY) process.stderr.write('请输入管理员密码（隐藏输入）：');
	const password = await input.question('');
	if (!loginRequestSchema.safeParse({ password }).success)
		throw new Error('密码长度不符合登录要求');
	process.stdout.write(`${await hashPassword(password)}\n`);
} finally {
	input.close();
	if (process.stdin.isTTY) process.stderr.write('\n');
}
