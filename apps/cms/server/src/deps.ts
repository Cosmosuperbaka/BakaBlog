import type { DatabaseSync } from 'node:sqlite';

export interface Dependencies {
	db: DatabaseSync;
	mediaDir: string;
	now: () => Date;
	newId: () => string;
	randomBytes: (size: number) => Buffer;
	config: {
		passwordHash: string;
		origin: string;
		production: boolean;
		maxUploadBytes?: number;
	};
}
