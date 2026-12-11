import type { DatabaseSync } from 'node:sqlite';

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
		staticDir?: string;
		hookOrigins?: readonly string[];
		passwordHash: string;
		origin: string;
		production: boolean;
		maxUploadBytes?: number;
	};
}
