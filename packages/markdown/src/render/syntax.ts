import type { Data } from 'unified';

// remark 暴露了分词器接口，但上游的词类注册表与类型来自它的私有依赖，这里从接口倒推。
export type Extension = NonNullable<Data['micromarkExtensions']>[number];
export type Construct = NonNullable<
	Exclude<NonNullable<Extension['text']>[number], readonly unknown[]>
>;
export type State = Parameters<Construct['tokenize']>[1];
export type TokenType = Parameters<Parameters<Construct['tokenize']>[0]['enter']>[0];

export const isLineEnd = (code: number | null) => code !== null && code < -2;
export const isSpace = (code: number | null) => code === 32 || code === -1 || code === -2;
