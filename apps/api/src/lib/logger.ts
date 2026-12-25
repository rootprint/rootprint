import { DrizzleQueryError } from 'drizzle-orm';
import { tryGetContext } from 'hono/context-storage';
import pino from 'pino';

import type { AppEnv } from '../env.js';
import { APP_VERSION } from '../utils/version.js';

/**
 * Drizzle puts a failed query's parameter values in its message, stack and `params`, and they can be
 * session tokens, client secrets or alert destination URLs. The SQL and the Postgres error stay.
 */
function dropQueryParams(err: unknown): void {
	for (let e = err; e instanceof Error; e = e.cause) {
		if (e instanceof DrizzleQueryError) {
			const message = `Failed query: ${e.query}`;
			e.stack = e.stack?.replace(e.message, () => message);
			e.message = message;
			e.params = [];
		}
	}
}

export const logger = pino({
	level: process.env.LOG_LEVEL ?? 'info',
	base: { 'service.name': 'rootprint-api', 'service.version': APP_VERSION },
	timestamp: pino.stdTimeFunctions.isoTime,
	formatters: { level: (label) => ({ level: label }) },
	serializers: {
		err: (err: Error) => {
			dropQueryParams(err);
			return pino.stdSerializers.err(err);
		}
	},
	// Any line written while a request is in flight carries its id, without threading a logger
	// through services.
	mixin: () => {
		const c = tryGetContext<AppEnv>();
		return c ? { 'http.request.id': c.get('requestId') } : {};
	}
});
