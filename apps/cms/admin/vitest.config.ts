import { fileURLToPath } from 'node:url';
import { defineConfig, mergeConfig } from 'vitest/config';
import vite from './vite.config.ts';

export default mergeConfig(
	vite,
	defineConfig({
		// 组件测试要用 Svelte 的客户端入口挂载，否则会解析到服务端版本。
		test: { server: { deps: { inline: [/@lucide/, /@bakablog/, /svelte/] } } },
		resolve: {
			conditions: ['browser'],
			alias: {
				'vitest-environment-svelte-client': fileURLToPath(
					new URL('./src/tests/client-environment.ts', import.meta.url),
				),
			},
		},
	}),
);
