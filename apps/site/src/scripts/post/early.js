// 阅读设置在首帧前生效：把本地存的选择写到 <html> 上。存储不可用（隐私模式、被禁用）时就用默认排法。
(() => {
	try {
		const saved = JSON.parse(localStorage.getItem('bakablog:reading') || '{}');
		const root = document.documentElement;
		if (/^(serif|kai|ipa|system)$/.test(saved.face)) root.dataset.face = saved.face;
		if (/^(s|l)$/.test(saved.size)) root.dataset.size = saved.size;
	} catch {}
})();
