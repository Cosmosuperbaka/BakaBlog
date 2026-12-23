/** 光标在第 line 行时所在的章节：之前最近的一个标题。没有就给 -1。 */
export function currentSection(sections: readonly { line: number }[], line: number) {
	return sections.findLastIndex((section) => section.line <= line);
}
