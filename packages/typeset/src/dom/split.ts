/** 在 offset 处拆开文字节点，返回后一半；撤销动作记进 undo，要按相反顺序执行。 */
export function split(node: Text, offset: number, undo: (() => void)[]) {
	const tail = node.splitText(offset);
	undo.push(() => {
		node.appendData(tail.data);
		tail.remove();
	});
	return tail;
}
