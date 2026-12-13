import { ApiError } from './api.ts';

export type Schedule = (action: () => void, delay: number) => () => void;
export const schedule: Schedule = (action, delay) => {
	const timer = setTimeout(action, delay);
	return () => clearTimeout(timer);
};

export class Task {
	busy = $state(false);
	error = $state.raw<ApiError | null>(null);
	private sequence = 0;

	get fields() {
		return this.error?.fields ?? {};
	}

	async run(action: () => Promise<void>) {
		if (this.busy) return false;
		return this.latest(action, () => {});
	}

	async latest<Value>(load: () => Promise<Value>, apply: (result: Value) => void) {
		const sequence = ++this.sequence;
		this.busy = true;
		this.error = null;
		try {
			const result = await load();
			if (sequence !== this.sequence) return false;
			apply(result);
			return true;
		} catch (error) {
			if (sequence === this.sequence)
				this.error = error instanceof ApiError ? error : new ApiError(0, 'internal', String(error));
			return false;
		} finally {
			if (sequence === this.sequence) this.busy = false;
		}
	}
}

type Paging = { limit?: number; offset?: number };
export class PagedList<Item, Query extends Paging> extends Task {
	items = $state.raw<Item[]>([]);
	total = $state(0);
	offset = $state(0);
	readonly limit: number;
	readonly filters = $state<Partial<Omit<Query, keyof Paging>>>({});
	private applied: Partial<Omit<Query, keyof Paging>> = {};
	private readonly read: (query: Query) => Promise<{ items: Item[]; total: number }>;

	constructor(read: (query?: Query) => Promise<{ items: Item[]; total: number }>, limit = 20) {
		super();
		this.read = read;
		this.limit = limit;
	}
	get page() {
		return this.offset / this.limit + 1;
	}
	get pages() {
		return Math.max(1, Math.ceil(this.total / this.limit));
	}
	apply() {
		this.applied = { ...this.filters };
		for (const key of Object.keys(this.applied) as (keyof typeof this.applied)[]) {
			if (this.applied[key] === '' || this.applied[key] === undefined) delete this.applied[key];
		}
		return this.load(0);
	}
	go(page: number) {
		return this.load((Math.min(this.pages, Math.max(page, 1)) - 1) * this.limit);
	}
	load(offset = this.offset) {
		const query = { ...this.applied, limit: this.limit, offset } as Query;
		return this.latest(
			async () => {
				let result = await this.read(query);
				if (offset > 0 && offset >= result.total) {
					offset = Math.max(0, Math.ceil(result.total / this.limit) - 1) * this.limit;
					result = await this.read({ ...query, offset });
				}
				return result;
			},
			({ items, total }) => {
				this.items = items;
				this.total = total;
				this.offset = offset;
			},
		);
	}
}

export class Collection<Item> extends Task {
	items = $state.raw<Item[]>([]);
	private readonly read: () => Promise<{ items: Item[] }>;
	constructor(read: () => Promise<{ items: Item[] }>) {
		super();
		this.read = read;
	}
	load() {
		return this.latest(this.read, ({ items }) => {
			this.items = items;
		});
	}
}

export function toTimestamp(local: string) {
	const date = new Date(local);
	return Number.isNaN(date.getTime()) ? local : date.toISOString();
}

export function move<Item>(items: Item[], from: number, to: number) {
	if (from < 0 || from >= items.length || to < 0 || to >= items.length) return;
	items.splice(to, 0, ...items.splice(from, 1));
}
