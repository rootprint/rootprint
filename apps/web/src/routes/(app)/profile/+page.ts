import { DEP } from '#lib/api/deps.js';
import { authClient } from '#lib/auth-client.js';
import type { PersonalApiKey } from '#lib/types.js';
import type { PageLoad } from './$types';

// Never throws: creating an API key reloads this page's data, and an error page would replace the
// dialog showing the new key, which can't be shown again.
async function loadHasPassword(): Promise<boolean | 'unknown'> {
	try {
		const { data, error } = await authClient.listAccounts();
		if (error) throw error;
		return data.some((a) => a.providerId === 'credential');
	} catch (e) {
		console.warn('[profile] could not determine sign-in method', e);
		return 'unknown';
	}
}

async function loadPersonalKeys(): Promise<PersonalApiKey[] | null> {
	try {
		const result = await authClient.apiKey.list();
		if (result.error) {
			console.warn('[profile] could not load personal API keys', result.error);
			return null;
		}
		return result.data?.apiKeys ?? null;
	} catch (e) {
		console.warn('[profile] could not load personal API keys', e);
		return null;
	}
}

export const load: PageLoad = async ({ depends }) => {
	depends(DEP.personalKeys);
	const [hasPassword, personalKeys] = await Promise.all([loadHasPassword(), loadPersonalKeys()]);
	return { hasPassword, personalKeys };
};
