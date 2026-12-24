import { Hono } from 'hono';
import type { Handler } from 'hono';

import { config } from '../../config.js';
import { CONTENT_TYPE_PROTOBUF } from '../../constants.js';
import type { KeyedEnv } from '../../env.js';
import { describe } from '../../lib/openapi/describe.js';
import { proxyToQuickwit, readUpstreamMessage } from '../../lib/quickwit/proxy.js';
import { requireIngestKey } from '../../middleware/require-api-key.js';
import { addLogAttrs } from '../../middleware/request-logging.js';
import { assertLogKey } from '../../services/api-key.service.js';
import { HttpError, unsupportedMediaType } from '../../utils/http-error.js';
import { otlpSuccess, readPartialSuccess } from '../../utils/otlp-response.js';

type Signal = 'logs' | 'traces';

const SIGNALS = {
	logs: { pkg: 'logs', proto: 'Logs', docsHint: ' See /send-logs/otlp for details.' },
	traces: { pkg: 'trace', proto: 'Trace', docsHint: '' }
} as const satisfies Record<Signal, { pkg: string; proto: string; docsHint: string }>;

const binary = (description: string) => ({
	type: 'string' as const,
	format: 'binary',
	description
});

const pbErr = (description: string) => ({
	description,
	content: { 'application/x-protobuf': { schema: binary('google.rpc.Status (protobuf)') } }
});

// Replaces the shared JSON error baseline. No 500: otlpErrorFromHttpError clamps 5xx to 503, the
// status OTLP clients treat as retryable.
const OTLP_ERRORS = {
	'400': pbErr('Upstream rejected the request'),
	'401': pbErr('Missing ingest bearer token'),
	'403': pbErr('Invalid ingest bearer token'),
	'404': pbErr('Route not found'),
	'413': pbErr('Payload too large'),
	'415': {
		// The one JSON error: an exporter sending the wrong content-type may not decode protobuf back.
		description:
			'Unsupported content-type (only application/x-protobuf accepted) — google.rpc.Status (JSON)',
		content: {
			'application/json': {
				schema: {
					type: 'object',
					description: 'google.rpc.Status',
					properties: {
						code: { type: 'integer', description: 'gRPC status code' },
						message: { type: 'string', description: 'Human-readable error message' }
					}
				}
			}
		}
	},
	'429': pbErr('Upstream rate limit exceeded — honour retry-after'),
	'503': pbErr('Upstream unavailable. Every upstream 5xx is reported as 503')
};

function signalDescribe(signal: Signal) {
	const { pkg, proto, docsHint } = SIGNALS[signal];
	return describe({
		tag: signal === 'logs' ? 'Log ingest' : 'Trace ingest',
		summary: `Ingest OTLP ${signal} (protobuf)`,
		description:
			`OTLP/HTTP ${signal} exporter endpoint. Accepts only application/x-protobuf ` +
			`(Export${proto}ServiceRequest). ` +
			(signal === 'traces'
				? 'Spans go to the single span store named by TRACE_INDEX_ID, not to the ingest key’s index. '
				: 'The destination index comes from the ingest key. ') +
			'Quickwit ' +
			'answers with JSON, so the response is re-encoded as protobuf, preserving the ' +
			'partial_success count of rejected records. ' +
			'Errors use the google.rpc.Status encoding: 415 is JSON, everything else is binary protobuf.' +
			docsHint,
		security: [{ ingestBearer: [] }],
		requestBody: {
			required: true,
			content: {
				'application/x-protobuf': {
					schema: binary(
						`Serialised opentelemetry.proto.collector.${pkg}.v1.Export${proto}ServiceRequest`
					)
				}
			}
		},
		baselineErrors: false,
		rawResponses: {
			'200': {
				description:
					`Accepted. Export${proto}ServiceResponse — empty when every record was accepted, or ` +
					'carrying partial_success when Quickwit rejected some.',
				content: {
					'application/x-protobuf': {
						schema: binary(
							`Serialised opentelemetry.proto.collector.${pkg}.v1.Export${proto}ServiceResponse`
						)
					}
				}
			},
			...OTLP_ERRORS
		}
	});
}

function signalHandler(signal: Signal): Handler<KeyedEnv> {
	const { pkg, docsHint } = SIGNALS[signal];
	const unsupportedMessage =
		'Only application/x-protobuf is accepted. If you are using ' +
		`@opentelemetry/exporter-${pkg}-otlp-http (defaults to JSON), switch to ` +
		`@opentelemetry/exporter-${pkg}-otlp-proto.${docsHint}`;
	const indexHeader = `qw-otel-${signal}-index`;

	return async (c) => {
		const apiKey = c.get('apiKey');
		const destinationIndex = signal === 'traces' ? config.traceIndexId : apiKey.indexId;
		addLogAttrs(c, { 'rootprint.index.id': destinationIndex });

		const baseType = c.req.header('content-type')?.split(';')[0].trim().toLowerCase();
		if (baseType !== CONTENT_TYPE_PROTOBUF) {
			throw unsupportedMediaType(unsupportedMessage, 'CONTENT_TYPE_UNSUPPORTED');
		}

		if (signal === 'logs') assertLogKey(apiKey);

		const result = await proxyToQuickwit(c, `/api/v1/otlp/v1/${signal}`, {
			'content-type': CONTENT_TYPE_PROTOBUF,
			[indexHeader]: destinationIndex
		});

		if (result.status >= 400) {
			// Preserve the upstream status: 413 and 429 mean different things to an exporter than 400.
			throw new HttpError(
				result.status,
				result.status === 429 ? 'UPSTREAM_RATE_LIMIT' : 'UPSTREAM_REJECTED',
				readUpstreamMessage(result.bodyBytes, 'Upstream rejected request'),
				undefined,
				result.headers.get('retry-after') ?? undefined
			);
		}

		const partialSuccess = readPartialSuccess(signal, result.bodyBytes);
		if (partialSuccess) {
			addLogAttrs(c, {
				'rootprint.ingest.rejected': Number(partialSuccess.rejectedLogRecords),
				...(partialSuccess.errorMessage
					? { 'rootprint.ingest.error': partialSuccess.errorMessage }
					: {})
			});
		}
		return otlpSuccess(partialSuccess);
	};
}

export const otlpRouter = new Hono<KeyedEnv>()
	.post('/logs', signalDescribe('logs'), requireIngestKey, signalHandler('logs'))
	.post('/traces', signalDescribe('traces'), requireIngestKey, signalHandler('traces'));
