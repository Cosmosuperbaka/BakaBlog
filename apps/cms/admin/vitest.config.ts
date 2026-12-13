import { fileURLToPath } from 'node:url';
import { defineConfig, mergeConfig } from 'vitest/config';
import vite from './vite.config.ts';

export default mergeConfig(
	vite,
	defineConfig({
		resolve: {
			alias: {
				'vitest-environment-svelte-client': fileURLToPath(
					new URL('./src/tests/client-environment.ts', import.meta.url),
				),
			},
		},
	}),
);
