/** 同一组表外词用于测量回调计数和全流程计时。 */
export function longWords() {
	let seed = 359;
	const varied = Array.from({ length: 1000 }, () => {
		seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
		return String.fromCharCode(97 + ((seed >>> 16) % 26));
	}).join('');
	let distinct = '';
	for (let cp = 65; distinct.length < 1000; cp++) {
		const ch = String.fromCodePoint(cp);
		if (/[\p{Lu}\p{Ll}]/u.test(ch)) distinct += ch;
	}
	return [
		['一万重复字母', 'x'.repeat(10000)],
		['一千混合小写字母', varied],
		['一千互异字母', distinct],
	] as const;
}
