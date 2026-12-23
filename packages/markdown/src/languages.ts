/**
 * 代码块认得的语言。键是围栏后写的名字，后面依次是显示的名字与其他写法。
 * 管理界面的语言下拉照这里的顺序排，写法说明也从这里列；语法在 render/verbatim.ts 里按需载入。
 */
const table = {
	astro: ['Astro'],
	c: ['C'],
	csharp: ['C#', 'c#', 'cs'],
	cpp: ['C++', 'c++'],
	css: ['CSS'],
	dart: ['Dart'],
	diff: ['Diff', 'patch'],
	dockerfile: ['Dockerfile', 'docker'],
	go: ['Go', 'golang'],
	graphql: ['GraphQL', 'gql'],
	html: ['HTML', 'htm'],
	http: ['HTTP'],
	ini: ['INI', 'properties', 'dotenv', 'env'],
	java: ['Java'],
	javascript: ['JavaScript', 'js', 'mjs', 'cjs'],
	json: ['JSON', 'jsonc'],
	jsx: ['JSX', 'javascriptreact'],
	kotlin: ['Kotlin', 'kt', 'kts'],
	latex: ['LaTeX', 'tex'],
	lua: ['Lua'],
	makefile: ['Makefile', 'make'],
	markdown: ['Markdown', 'md'],
	nginx: ['Nginx'],
	php: ['PHP'],
	powershell: ['PowerShell', 'ps', 'ps1', 'pwsh'],
	python: ['Python', 'py'],
	ruby: ['Ruby', 'rb'],
	rust: ['Rust', 'rs'],
	scss: ['SCSS'],
	bash: ['Shell', 'sh', 'shell', 'shellscript', 'zsh'],
	sql: ['SQL'],
	svelte: ['Svelte'],
	swift: ['Swift'],
	toml: ['TOML'],
	tsx: ['TSX', 'typescriptreact'],
	typescript: ['TypeScript', 'ts', 'mts', 'cts'],
	vue: ['Vue'],
	xml: ['XML', 'svg'],
	yaml: ['YAML', 'yml'],
	bat: ['批处理', 'batch', 'cmd'],
	console: ['终端', 'shellsession', 'terminal'],
	mermaid: ['流程图', 'mmd'],
} satisfies Record<string, readonly [name: string, ...others: string[]]>;

export type Language = keyof typeof table;

/** 每种语言与它显示的名字。 */
export const languages = Object.entries(table).map(
	([language, [name]]) => [language as Language, name as string] as const,
);

const labels = new Map(
	Object.entries(table).flatMap(([language, [, ...others]]) =>
		[language, ...others].map((label) => [label, language as Language] as const),
	),
);

/** 围栏后写的是哪种语言，不分大小写；不认识的是 undefined。 */
export const languageOf = (label: string) => labels.get(label.toLowerCase());

/** 没写语言，或写明了只是文字。 */
export const isPlainText = (label: string) => /^(?:te?xt|plain(?:text)?)?$/i.test(label);

/** 代码块上显示的名字；不认识的语言照作者写的显示。 */
export function languageName(label: string): string {
	const language = languageOf(label);
	if (language) return table[language][0];
	return isPlainText(label) ? '文本' : label;
}
