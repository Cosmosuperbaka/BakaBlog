import { createAdmin } from './admin.svelte.ts';

export const admin = createAdmin(window);
export const api = admin.api;
