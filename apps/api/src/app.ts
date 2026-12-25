import { Hono, type Context } from 'hono';
import type { Schema } from 'hono/types';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { ApplyGlobalResponse } from 'hono/client';
import { cors } from 'hono/cors';
import { compress } from 'hono/compress';
import { contextStorage } from 'hono/context-storage';
import { serveStatic } from 'hono/bun';
import { HTTPException } from 'hono/http-exception';
import { requestId as requestIdMiddleware } from 'hono/request-id';
import { secureHeaders } from 'hono/secure-headers';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { QuickwitError } from '@rootprint-io/quickwit-js';

import { config } from './config.js';
import type { AppEnv, AuthedEnv } from './env.js';
import { initAuth } from './lib/auth.js';
import { connectDb, db, runMigrations } from './lib/db.js';
import { logger } from './lib/logger.js';
import { isHangup, probeQuickwit, quickwit } from './lib/quickwit/client.js';
import { addLogAttrs, isApiPath, requestLogging } from './middleware/request-logging.js';
import { requireUser } from './middleware/require-user.js';
import { adminActivityRouter } from './routes/admin/activity.js';
import { clusterRouter } from './routes/admin/cluster.js';
import { metricsRouter } from './routes/admin/metrics.js';
import { authRouter } from './routes/auth.js';
import { healthRouter } from './routes/health.js';
import { indexesRouter } from './routes/indexes.js';
import { ndjsonRouter } from './routes/ingest/ndjson.js';
import { otlpRouter } from './routes/ingest/otlp.js';
import { settingsRouter } from './routes/settings.js';
import { sharesRouter } from './routes/shares.js';
import { apiKeysRouter } from './routes/api-keys.js';
import { mcpRouter } from './routes/mcp.js';
import { servicesRouter } from './routes/services.js';
import { tracesRouter } from './routes/traces.js';
import { usersRouter } from './routes/users.js';
import { serviceAccountsRouter } from './routes/service-accounts.js';
import { alertDestinationsRouter } from './routes/alert-destinations.js';
import type { ApiErrorBody } from './types.js';
import { HttpError, isPublicError } from './utils/http-error.js';
import { quickwitErrorToHttp } from './lib/quickwit/errors.js';
import { Code, otlpError, otlpErrorFromHttpError } from './utils/otlp-response.js';
import { getBetterAuthSecret } from './lib/secret.js';
import { startStatsCollector } from './services/index-stats.service.js';
import { buildSpec } from './lib/openapi/spec.js';

// Resolves to apps/web/build from both src/app.ts (dev) and dist/app.js (prod): both are two segments deep in apps/api.
const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../web/build');

function withAuth<E extends AuthedEnv, S extends Schema>(router: Hono<E, S, ''>) {
	return new Hono<AppEnv>().use('*', requireUser).route('/', router);
}

function errorJson(c: Context, body: ApiErrorBody['error'], status: ContentfulStatusCode) {
	return c.json({ error: body }, status);
}

export const app = new Hono<AppEnv>();

app.use('*', contextStorage());
app.use('*', requestIdMiddleware());
app.use('*', secureHeaders({ strictTransportSecurity: false }));
app.use('*', requestLogging);
app.use('*', compress());
app.use(
	'*',
	cors({
		origin: (origin) => (config.trustedOrigins.includes(origin) ? origin : null),
		credentials: true
	})
);

app.onError((rawErr, c) => {
	// The client hung up and its aborted search threw: not a fault, and nobody reads this response.
	// 499 is nginx's "client closed request".
	if (isHangup(rawErr)) return new Response(null, { status: 499 });
	const requestId = c.get('requestId');
	let err: Error = rawErr;
	if (rawErr instanceof QuickwitError) {
		err = quickwitErrorToHttp(rawErr);
	} else if (rawErr instanceof HTTPException) {
		const message = rawErr.message || 'Request failed';
		err =
			rawErr.status === 400
				? new HttpError(400, 'INVALID_JSON', message)
				: new HttpError(rawErr.status, 'HTTP_ERROR', message);
	}

	// A fault is an error whose message clients never see; it logs with its stack. A transient
	// error (retryAfter) is client-safe and logs its cause's message instead.
	const fault = !(err instanceof HttpError) || !isPublicError(err);
	const cause = err.cause instanceof Error ? err.cause.message : undefined;
	addLogAttrs(c, {
		'error.type': err instanceof HttpError ? err.code : 'INTERNAL',
		...(fault ? { err: rawErr } : {}),
		...(!fault && cause ? { 'error.message': cause } : {})
	});

	if (c.req.path.startsWith('/v1/')) {
		return err instanceof HttpError
			? otlpErrorFromHttpError(err)
			: otlpError(503, Code.UNAVAILABLE, 'Upstream unavailable', 5);
	}

	if (err instanceof HttpError) {
		// retryAfter marks a client-safe transient error: keep its message and advertise Retry-After.
		if (err.retryAfter != null) c.header('Retry-After', String(err.retryAfter));
		return errorJson(
			c,
			{
				code: err.code,
				message: fault ? 'Internal server error' : err.message,
				statusCode: err.statusCode,
				requestId,
				...(!fault && err.details ? { details: err.details } : {})
			},
			err.statusCode as ContentfulStatusCode
		);
	}

	return errorJson(
		c,
		{ code: 'INTERNAL', message: 'Internal server error', statusCode: 500, requestId },
		500
	);
});

app.notFound((c) => {
	addLogAttrs(c, { 'error.type': 'ROUTE_NOT_FOUND' });
	if (c.req.path.startsWith('/v1/')) {
		return otlpError(404, Code.NOT_FOUND, 'Route not found');
	}
	return errorJson(
		c,
		{
			code: 'ROUTE_NOT_FOUND',
			message: 'Route not found',
			statusCode: 404,
			requestId: c.get('requestId')
		},
		404
	);
});

const routes = app
	.route('/api/health', healthRouter)
	.route('/api/auth', authRouter)
	.route('/api/indexes', indexesRouter)
	.route('/api/traces', tracesRouter)
	.route('/api/services', servicesRouter)
	.route('/api/mcp', mcpRouter)
	.route('/api/admin/metrics', withAuth(metricsRouter))
	.route('/api/admin/cluster', withAuth(clusterRouter))
	.route('/api/admin/activity', withAuth(adminActivityRouter))
	.route('/api/users', withAuth(usersRouter))
	.route('/api/service-accounts', withAuth(serviceAccountsRouter))
	.route('/api/alert-destinations', withAuth(alertDestinationsRouter))
	.route('/api/api-keys', withAuth(apiKeysRouter))
	.route('/api/shares', withAuth(sharesRouter))
	.route('/api/settings', withAuth(settingsRouter))
	.route('/api/ingest', ndjsonRouter)
	.route('/v1', otlpRouter);

let openAPISpec: ReturnType<typeof buildSpec> | undefined;
app.get('/api/openapi.json', async (c) => {
	openAPISpec ??= buildSpec(app);
	return c.json(await openAPISpec);
});

// SPA static-file serving. Mounted AFTER `routes`, so an API path reaching here matched no route:
// send it to app.notFound()'s JSON 404 contract instead of the SPA handlers below.
app.use('*', async (c, next) => (isApiPath(c.req.path) ? c.notFound() : next()));

app.use('*', async (c, next) => {
	await next();
	if (c.req.path.startsWith('/_app/immutable/')) {
		c.header('Cache-Control', 'public, max-age=31536000, immutable');
	} else if (/\.(?:woff2?|png|ico|svg|webp)$/.test(c.req.path)) {
		c.header('Cache-Control', 'public, max-age=604800');
	} else {
		c.header('Cache-Control', 'no-cache');
	}
});

app.use('*', serveStatic({ root: webRoot }));

// SPA fallback: anything still unmatched gets index.html.
app.get('*', serveStatic({ path: 'index.html', root: webRoot }));

/**
 * Everything before the listener: DB, migrations, secret, Quickwit probe, Better Auth. Resolves to
 * the Quickwit version.
 */
export async function boot(): Promise<string | undefined> {
	await connectDb();
	await runMigrations();
	const secret = await getBetterAuthSecret(db);
	const quickwitVersion = await probeQuickwit();
	await initAuth(secret);
	return quickwitVersion;
}

async function main(): Promise<void> {
	logger.info('booting api');
	const quickwitVersion = await boot();

	startStatsCollector(db, quickwit);

	const server = Bun.serve({
		fetch: app.fetch,
		hostname: '0.0.0.0',
		port: config.port,
		idleTimeout: 255
	});
	const shutdown = async (signal: NodeJS.Signals) => {
		logger.info({ signal }, 'shutting down api');
		await server.stop();
		process.exit(0);
	};
	process.on('SIGTERM', shutdown);
	process.on('SIGINT', shutdown);

	logger.info(
		{
			'server.port': config.port,
			'rootprint.trace_index.id': config.traceIndexId,
			...(quickwitVersion ? { 'rootprint.quickwit.version': quickwitVersion } : {})
		},
		'api listening'
	);
}

if (import.meta.main) {
	main().catch((err) => {
		logger.error({ err }, 'boot failed');
		process.exit(1);
	});
}

export type RoutesWithErrors = ApplyGlobalResponse<
	typeof routes,
	{
		400: { json: ApiErrorBody };
		401: { json: ApiErrorBody };
		403: { json: ApiErrorBody };
		404: { json: ApiErrorBody };
		409: { json: ApiErrorBody };
		413: { json: ApiErrorBody };
		415: { json: ApiErrorBody };
		422: { json: ApiErrorBody };
		429: { json: ApiErrorBody };
		500: { json: ApiErrorBody };
		503: { json: ApiErrorBody };
	}
>;
