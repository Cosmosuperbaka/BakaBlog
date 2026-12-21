/** 能着色的代码语言与它们显示的名字；管理界面的语言下拉也用这一份。 */
export const languageNames = {
	javascript: 'JavaScript',
	typescript: 'TypeScript',
	jsx: 'JSX',
	tsx: 'TSX',
	shellscript: 'Shell',
	python: 'Python',
	yaml: 'YAML',
	cpp: 'C++',
	c: 'C',
	csharp: 'C#',
	html: 'HTML',
	css: 'CSS',
	json: 'JSON',
	markdown: 'Markdown',
	sql: 'SQL',
	rust: 'Rust',
	go: 'Go',
	java: 'Java',
	diff: 'Diff',
};
export type Language = keyof typeof languageNames;

/** 围栏上常见的简写。 */
export const aliases = new Map<string, Language>([
	['js', 'javascript'],
	['mjs', 'javascript'],
	['ts', 'typescript'],
	['sh', 'shellscript'],
	['bash', 'shellscript'],
	['zsh', 'shellscript'],
	['py', 'python'],
	['yml', 'yaml'],
	['c++', 'cpp'],
	['c#', 'csharp'],
	['cs', 'csharp'],
	['md', 'markdown'],
	['rs', 'rust'],
]);
