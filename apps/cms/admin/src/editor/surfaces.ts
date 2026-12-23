import type { EditorMode, Surface, SurfaceHost } from './types.ts';

export type MakeSurface = (parent: HTMLElement, text: string, host: SurfaceHost) => Surface;

/** 两种编辑面各带一整套编辑库，用到哪种才取哪种。 */
const sources: Record<EditorMode, () => Promise<MakeSurface>> = {
	visual: async () => (await import('./visual/surface.ts')).visualSurface,
	source: async () => (await import('./cm/surface.ts')).sourceSurface,
};

export const loadSurface = (mode: EditorMode) => sources[mode]();

/** 手上的都取完、浏览器空下来以后，把另一种也备好：切换时不用等，断网了也切得过去。 */
export function prefetchSurface(mode: EditorMode) {
	// 没有备好不要紧，切换时会再取一次，那时失败才需要告诉用户。
	window.requestIdleCallback?.(() => void loadSurface(mode).catch(() => {}));
}
