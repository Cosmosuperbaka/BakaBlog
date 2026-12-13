import { z } from 'zod';

// 各入口共享默认提示，显式字段提示优先。
z.config(z.locales.zhCN());

export * from './activity.ts';
export * from './api.ts';
export * from './comments.ts';
export * from './entities.ts';
export * from './mcp.ts';
export * from './routes.ts';
