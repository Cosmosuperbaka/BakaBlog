// 统一验证入口：静态检查、类型检查、测试、构建，任一步失败即退出。
import { spawnSync } from 'node:child_process';

// pnpm run 会提供当前入口。用 Node 直接执行脚本，跳过 Windows 的 pnpm.cmd。
const pnpm = process.env.npm_execpath || 'pnpm';
const [command, ...args] = /\.[cm]?js$/i.test(pnpm) ? [process.execPath, pnpm] : [pnpm];

const only = process.argv.slice(2);
for (const name of ['lint', 'typecheck', 'test', 'build']) {
	if (only.length > 0 && !only.includes(name)) continue;
	console.log(`\n▶ ${name}`);
	const result = spawnSync(command, [...args, name], { stdio: 'inherit' });
	if (result.error) throw result.error;
	if (result.status !== 0) {
		console.error(`✗ ${name} 未通过`);
		process.exit(result.status ?? 1);
	}
}
console.log('\n✓ 全部通过');
