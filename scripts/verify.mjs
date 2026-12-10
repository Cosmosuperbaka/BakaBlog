// 统一验证入口：静态检查、类型检查、测试、构建，任一步失败即退出。
import { spawnSync } from 'node:child_process';

const steps = [
	['lint', ['pnpm', 'lint']],
	['typecheck', ['pnpm', 'typecheck']],
	['test', ['pnpm', 'test']],
	['build', ['pnpm', 'build']],
];

const only = process.argv.slice(2);
for (const [name, [command, ...args]] of steps) {
	if (only.length > 0 && !only.includes(name)) continue;
	console.log(`\n▶ ${name}`);
	const result = spawnSync(command, args, {
		stdio: 'inherit',
		shell: process.platform === 'win32',
	});
	if (result.status !== 0) {
		console.error(`✗ ${name} 未通过`);
		process.exit(result.status ?? 1);
	}
}
console.log('\n✓ 全部通过');
