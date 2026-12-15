import { albumSchema, noteSchema } from '@bakablog/contract';
import { type ZodType, z } from 'zod';

/** 数组字段的项数上限，直接读契约 schema，契约改了这里自动跟着变。 */
export function maxItems(schema: ZodType): number | undefined {
	return z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }).maxItems;
}

export const noteImageMax = maxItems(noteSchema.shape.images);
export const albumPhotoMax = maxItems(albumSchema.shape.photos);
