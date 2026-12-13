/** 自检逐组核对字宽，站点在构建时把同一批样字放入子集。 */
export const probeHan = '天地中文';
export const probeGroups = ['WiAM09', 'az.?!48', '《》，。', probeHan] as const;
export const probeQuote = '“';
export const probeText = probeGroups.join('') + probeQuote;
