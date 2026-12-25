import type { DatabaseSync } from 'node:sqlite';

export function timer(action: () => Promise<void>, delay: number) {
	const handle = setTimeout(action, delay);
	handle.unref();
	return () => clearTimeout(handle);
}

export interface Dependencies {
	db: DatabaseSync;
	mediaDir: string;
	now: () => Date;
	newId: () => string;
	randomBytes: (size: number) => Buffer;
	fetch: typeof fetch;
	schedule?: (action: () => Promise<void>, delay: number) => () => void;
	logger?: {
		error: (event: { method: string; path: string; location: string; cause: string }) => void;
	};
	config: {
		readerOrigin?: string;
		commentHashKey?: string;
		trustedProxyHops?: number;
		commentLimit10m?: number;
		commentLimitDay?: number;
		commentPendingLimit?: number;
		staticDir?: string;
		hookOrigins?: readonly string[];
		hookToken?: string;
		hookBody?: string;
		passwordHash: string;
		/** 浏览器里打开后台用的地址，可以带一段路径，写法见契约的 cmsUrl。 */
		url: string;
		production: boolean;
		maxUploadBytes?: number;
	};
}
