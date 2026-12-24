import { z } from 'zod';
import { inputError } from './input-error.ts';

// 各入口共享默认提示，显式字段提示优先。
z.config({ ...z.locales.zhCN(), customError: inputError });

export * from './activity.ts';
export * from './api.ts';
export * from './comments.ts';
export * from './entities.ts';
export * from './friends.ts';
export { limits } from './limits.ts';
export * from './mcp.ts';
export { submissionReceivedSchema } from './reader.ts';
export * from './routes.ts';
export * from './visits.ts';
