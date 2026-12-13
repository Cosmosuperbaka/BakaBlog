import { controller, type Typesetter, type TypesetterOptions } from './controller.ts';
import { browserLayout } from './layout.ts';
import { probe } from './probe.ts';

export type { Typesetter, TypesetterOptions } from './controller.ts';

export async function createTypesetter(options: TypesetterOptions): Promise<Typesetter> {
	const layout = browserLayout();
	return controller(options, layout, await probe(options.fonts, layout, options.probeWeights));
}
