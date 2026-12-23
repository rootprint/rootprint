import type { Context, MiddlewareHandler } from 'hono';

import type { AuthedEnv } from '../env.js';
import { db } from '../lib/db.js';
import { quickwit } from '../lib/quickwit/client.js';
import { getIndexConfig, getIndexMeta } from '../services/index.service.js';
import type { IndexConfig, IndexMeta } from '../services/index.service.js';
import { notFound } from '../utils/http-error.js';
import { addLogAttrs } from './request-logging.js';

type IndexMetaEnv = AuthedEnv & {
	Variables: AuthedEnv['Variables'] & { indexMeta: IndexMeta };
};

export type IndexConfigEnv = AuthedEnv & {
	Variables: AuthedEnv['Variables'] & { indexConfig: IndexConfig };
};

// The `/:indexId` route pattern guarantees a non-empty segment, so the missing-id guard is
// defensive; it intentionally answers 404 (not a 400 validation error) for that case.
function indexIdOf(c: Context): string {
	const indexId = c.req.param('indexId');
	if (!indexId) throw notFound('Index not found');
	addLogAttrs(c, { 'rootprint.index.id': indexId });
	return indexId;
}

// Both middlewares below fetch once and stash on the context so handlers don't re-fetch.
export const withIndexMeta: MiddlewareHandler<IndexMetaEnv> = async (c, next) => {
	c.set('indexMeta', await getIndexMeta(db, quickwit, indexIdOf(c)));
	await next();
};

// getIndexConfig 404s if the index doesn't exist or is a trace index.
export const withIndexConfig: MiddlewareHandler<IndexConfigEnv> = async (c, next) => {
	c.set('indexConfig', await getIndexConfig(db, quickwit, indexIdOf(c)));
	await next();
};
