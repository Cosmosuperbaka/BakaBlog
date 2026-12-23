/** 把同名控件里排在最前面的一个滚进视野并聚焦。控件的 name 写成接口的字段路径。 */
export function locateField(...fields: string[]) {
	const [first] = fields
		.flatMap((field) => [...document.getElementsByName(field)])
		.sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
	first?.scrollIntoView({ block: 'center', behavior: 'smooth' });
	first?.focus({ preventScroll: true });
}
