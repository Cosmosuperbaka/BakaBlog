import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { loginRequestSchema } from '@bakablog/contract';
import { hashPassword } from '../password.ts';

const terminal = Boolean(process.stdin.isTTY);
// 交互输入由 readline 管理终端，回显写往空输出。明文不经过命令行参数。
const input = createInterface({
	input: process.stdin,
	terminal,
	historySize: 0,
	output: new Writable({
		write(_chunk, _encoding, done) {
			done();
		},
	}),
});
if (terminal) process.stderr.write('管理员密码（至少 12 个字符，输入时不显示）：');
const password = await input.question('');
input.close();
// 回车也没有回显，补一个换行，哈希才不会接在提示后面。
if (terminal) process.stderr.write('\n');

const problem =
	[...password].length < 12
		? '密码太短，至少 12 个字符。'
		: loginRequestSchema.safeParse({ password }).success
			? null
			: '密码太长，登录时填不下。';
if (problem) {
	process.stderr.write(`${problem}\n`);
	process.exitCode = 1;
} else process.stdout.write(`${await hashPassword(password)}\n`);
