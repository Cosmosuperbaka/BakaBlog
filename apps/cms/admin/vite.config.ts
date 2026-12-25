import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig, type Plugin } from 'vite';

// 开发时把接口与媒体转发给本机的 CMS 服务端；此时服务端的 CMS_URL 要设成这里的开发地址。
const server = process.env.CMS_DEV_SERVER ?? 'http://127.0.0.1:3000';

/**
 * 渲染器解码实体用的 decode-named-character-reference 在 browser 条件下会去碰 document，
 * 编辑器预览的 Worker 里没有 document。不能整体加上 worker 条件（Svelte 会因此解析到服务端版本），
 * 所以只把这一个包换成它不依赖 DOM 的实现（它在主线程里用这一份也一样）。
 */
const entitiesWithoutDom: Plugin = {
	name: 'entities-without-dom',
	enforce: 'pre',
	async resolveId(id, importer, options) {
		if (id !== 'decode-named-character-reference') return null;
		const resolved = await this.resolve(id, importer, { ...options, skipSelf: true });
		return resolved && { ...resolved, id: resolved.id.replace(/index\.dom\.js$/, 'index.js') };
	},
};

export default defineConfig({
	// 后台可能放在域名下的一段路径里，构建时还不知道是哪里：一律用相对地址，入口页里的由服务端写成完整的路径。
	base: './',
	plugins: [svelte(), entitiesWithoutDom],
	server: {
		port: 4388,
		strictPort: true,
		proxy: { '/api': server, '/media': server },
	},
	// 开发时依赖会先预打包，同样要换。
	optimizeDeps: { rolldownOptions: { plugins: [entitiesWithoutDom] } },
	// 编辑器预览的渲染线程要按需分块加载 Shiki 与 KaTeX，只有 ES 模块格式的 Worker 能分块。
	worker: { format: 'es', plugins: () => [entitiesWithoutDom] },
	// 服务端的 CSP 只放行同源资源，所以字体等资源不内联成 data 地址。
	build: { target: 'es2023', assetsInlineLimit: 0 },
});
