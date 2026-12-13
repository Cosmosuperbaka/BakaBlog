import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig, type Plugin } from 'vite';

// 开发时把接口与媒体转发给本机的 CMS 服务端；此时服务端的 CMS_ORIGIN 要设成这里的开发地址。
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

/**
 * 纹样的生成器只在构建时跑（DESIGN.md「纹样」）：登录页的流水与主题按钮的月相
 * 在这里生成成字符串，页面从 virtual:patterns 取用，客户端不带生成器。
 */
const patterns: Plugin = {
	name: 'bakablog-patterns',
	resolveId: (id) => (id === 'virtual:patterns' ? '\0virtual:patterns' : null),
	async load(id) {
		if (id !== '\0virtual:patterns') return null;
		const { moon, stream } = await import('@bakablog/design/patterns');
		const art = {
			moonIcon: moon({ key: 'theme' }).svg,
			streamFall: stream({ kind: 'fall', seed: 'admin:login' }).svg,
		};
		return Object.entries(art)
			.map(([name, svg]) => `export const ${name} = ${JSON.stringify(svg)};`)
			.join('\n');
	},
};

export default defineConfig({
	plugins: [svelte(), entitiesWithoutDom, patterns],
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
