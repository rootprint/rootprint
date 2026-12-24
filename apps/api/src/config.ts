import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { config as loadEnv } from 'dotenv';

import { intEnv, optionalUrlEnv, requireEnv, requireUrlEnv } from './utils/require-env.js';

const repoRootEnv = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../.env');
loadEnv({ path: repoRootEnv });

const origin = requireUrlEnv('ORIGIN');
const frontendUrl = optionalUrlEnv('FRONTEND_URL');

export const config = {
	databaseUrl: requireEnv('DATABASE_URL'),
	origin,
	quickwitUrl: requireUrlEnv('QUICKWIT_URL'),
	traceIndexId: process.env.TRACE_INDEX_ID || 'otel-traces-v0_9',
	frontendUrl,
	trustedOrigins: frontendUrl ? [origin, frontendUrl] : [origin],
	port: intEnv('PORT', 8282),
	trustedProxyHops: intEnv('TRUST_PROXY_HOPS', 0),
	rateLimitWindowMs: intEnv('RATE_LIMIT_WINDOW_MS', 60_000),
	publicAuthRateLimit: intEnv('PUBLIC_AUTH_RATE_LIMIT', 30),
	readRateLimit: intEnv('READ_RATE_LIMIT', 300),
	searchAuditRetentionDays: intEnv('SEARCH_AUDIT_RETENTION_DAYS', 30, { min: 30 }),
	oidcDiscoveryTimeoutMs: intEnv('OIDC_DISCOVERY_TIMEOUT_MS', 5_000, { min: 100 }),
	oidcRetryMs: intEnv('OIDC_RETRY_MS', 60_000, { min: 100 }),
	ingestProxyTimeoutMs: intEnv('INGEST_PROXY_TIMEOUT_MS', 120_000, { min: 1_000 })
};
