import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';

// 开发时把接口与媒体转发给本机的 CMS 服务端；此时服务端的 CMS_ORIGIN 要设成这里的开发地址。
const server = process.env.CMS_DEV_SERVER ?? 'http://127.0.0.1:3000';

export default defineConfig({
	plugins: [svelte()],
	server: {
		port: 4388,
		strictPort: true,
		proxy: { '/api': server, '/media': server },
	},
	// 服务端的 CSP 只放行同源资源，所以字体等资源不内联成 data 地址。
	build: { target: 'es2023', assetsInlineLimit: 0 },
});
