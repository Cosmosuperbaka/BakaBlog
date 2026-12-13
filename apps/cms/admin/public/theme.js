// 在第一次绘制前写上手动选过的昼夜，避免先闪一下系统配色。存储键与 src/components/ui/theme.svelte.ts 一致。
try {
	const scheme = localStorage.getItem('bakablog-theme');
	if (scheme === 'light' || scheme === 'dark') document.documentElement.dataset.theme = scheme;
} catch {
	// 存储不可用时跟随系统。
}
