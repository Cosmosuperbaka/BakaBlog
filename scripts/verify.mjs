// 统一验证入口：静态检查、类型检查、测试、构建，任一步失败即退出。
import { spawnSync } from 'node:child_process';

function fail(message, code = 1) {
	console.error(message);
	process.exit(code);
}

const steps = ['lint', 'typecheck', 'test', 'build'];
const only = process.argv.slice(2);
const unknown = only.filter((name) => !steps.includes(name));
if (unknown.length > 0)
	fail(`✗ 没有「${unknown.join('」「')}」这一步，可选的是 ${steps.join('、')}；不写就全跑`);

// pnpm run 会提供当前入口。用 Node 直接执行脚本，跳过 Windows 的 pnpm.cmd。
const pnpm = process.env.npm_execpath || 'pnpm';
const [command, ...args] = /\.[cm]?js$/i.test(pnpm) ? [process.execPath, pnpm] : [pnpm];

for (const name of steps) {
	if (only.length > 0 && !only.includes(name)) continue;
	console.log(`\n▶ ${name}`);
	const { error, status } = spawnSync(command, [...args, name], { stdio: 'inherit' });
	if (error?.code === 'ENOENT') fail('✗ 找不到 pnpm，请用 pnpm verify 运行');
	if (error) throw error;
	if (status !== 0) fail(`✗ ${name} 未通过`, status ?? 1);
}
console.log('\n✓ 全部通过');
