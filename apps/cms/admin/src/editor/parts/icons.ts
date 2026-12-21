/** 编辑器用到的图标，逐个按路径引入，构建时只打包这些。 */
export { default as Bold } from '@lucide/svelte/icons/bold';
export { default as CircleAlert } from '@lucide/svelte/icons/circle-alert';
export { default as Code } from '@lucide/svelte/icons/code';
export { default as Image } from '@lucide/svelte/icons/image';
export { default as Info } from '@lucide/svelte/icons/info';
export { default as Italic } from '@lucide/svelte/icons/italic';
export { default as Link } from '@lucide/svelte/icons/link';
export { default as List } from '@lucide/svelte/icons/list';
export { default as ListOrdered } from '@lucide/svelte/icons/list-ordered';
export { default as Minus } from '@lucide/svelte/icons/minus';
export { default as Redo2 } from '@lucide/svelte/icons/redo-2';
export { default as Sigma } from '@lucide/svelte/icons/sigma';
export { default as SquareCode } from '@lucide/svelte/icons/square-code';
export { default as Strikethrough } from '@lucide/svelte/icons/strikethrough';
export { default as Table } from '@lucide/svelte/icons/table';
export { default as TextQuote } from '@lucide/svelte/icons/text-quote';
export { default as Undo2 } from '@lucide/svelte/icons/undo-2';

export type IconComponent = typeof import('@lucide/svelte/icons/bold').default;
