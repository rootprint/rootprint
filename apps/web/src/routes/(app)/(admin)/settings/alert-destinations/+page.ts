import type { PageLoad } from './$types';
import { listDestinations } from '#lib/api/alert-destinations.js';
import { DEP } from '#lib/api/deps.js';

export const load: PageLoad = async ({ depends }) => {
	depends(DEP.alertDestinations);
	return { destinations: await listDestinations() };
};
