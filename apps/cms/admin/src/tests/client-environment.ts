// 让 Vite 按客户端编译 Svelte 的响应式模块。编辑器模型本身不依赖 DOM。
export default {
	name: 'svelte-client',
	viteEnvironment: 'client',
	setup: () => ({ teardown() {} }),
};
