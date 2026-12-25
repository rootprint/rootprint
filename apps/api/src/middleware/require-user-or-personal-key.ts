import type { MiddlewareHandler } from 'hono';
import type { ApiKey } from '@better-auth/api-key';

import type { AuthedEnv } from '../env.js';
import { auth } from '../lib/auth.js';
import { extractBearerToken } from '../utils/bearer.js';
import { forbidden, internal, unauthorized } from '../utils/http-error.js';
import { requireUser } from './require-user.js';

type Scope = Record<string, string[]>;

export const LOGS_READ: Scope = { logs: ['read'] };

type VerifyApiKeyFn = (opts: {
	body: { key: string; permissions?: Record<string, string[]> };
}) => Promise<
	| { valid: boolean; error: { message: string | undefined; code: string }; key: null }
	| { valid: boolean; error: null; key: Omit<ApiKey, 'key'> | null }
>;
function getVerifyApiKey(): VerifyApiKeyFn {
	return (auth().api as unknown as { verifyApiKey: VerifyApiKeyFn }).verifyApiKey;
}

export function requireUserOrPersonalKey(required: Scope): MiddlewareHandler<AuthedEnv> {
	return async (c, next) => {
		const bearer = extractBearerToken(c.req.header('authorization'));
		if (!bearer) {
			return (requireUser as MiddlewareHandler<AuthedEnv>)(c, next);
		}

		let result: Awaited<ReturnType<VerifyApiKeyFn>>;
		try {
			result = await getVerifyApiKey()({
				body: { key: bearer, permissions: required }
			});
		} catch (err) {
			throw internal('API key verification failed', err);
		}

		if (!result.valid || !result.key) {
			if (result.error?.code === 'KEY_DISABLED' || result.error?.code === 'KEY_NOT_FOUND') {
				throw forbidden('API key is not allowed', 'PERSONAL_KEY_FORBIDDEN');
			}
			throw unauthorized('Invalid API key', 'PERSONAL_KEY_INVALID');
		}

		// The owner always exists: deleting a user cascades to their keys.
		c.set('session', { user: { id: result.key.referenceId, role: 'user' } });
		c.set('apiKeyActor', { keyId: result.key.id });
		await next();
	};
}
