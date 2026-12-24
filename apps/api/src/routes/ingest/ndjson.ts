import * as v from 'valibot';
import { Hono } from 'hono';

import { CONTENT_TYPE_JSON } from '../../constants.js';
import type { KeyedEnv } from '../../env.js';
import { describe } from '../../lib/openapi/describe.js';
import { proxyToQuickwit } from '../../lib/quickwit/proxy.js';
import { requireIngestKey } from '../../middleware/require-api-key.js';
import { addLogAttrs } from '../../middleware/request-logging.js';
import { NdjsonIngestResponse } from '../../schemas/responses/ingest.js';
import { assertLogKey } from '../../services/api-key.service.js';

/** Quickwit's counts for the request line; an unexpected body adds nothing. */
function ingestOutcome(bodyBytes: ArrayBuffer): Record<string, number> {
	let json: unknown;
	try {
		json = JSON.parse(new TextDecoder().decode(bodyBytes));
	} catch {
		return {};
	}
	const parsed = v.safeParse(NdjsonIngestResponse, json);
	if (!parsed.success) return {};
	const { num_docs_for_processing, num_ingested_docs, num_rejected_docs = 0 } = parsed.output;
	return {
		'rootprint.ingest.accepted': num_ingested_docs ?? num_docs_for_processing - num_rejected_docs,
		'rootprint.ingest.rejected': num_rejected_docs
	};
}

export const ndjsonRouter = new Hono<KeyedEnv>().post(
	'/ndjson',
	describe({
		tag: 'Log ingest',
		summary: 'Ingest NDJSON log documents',
		description:
			'Proxies an NDJSON log payload (one JSON object per line) to Quickwit for the index associated with the ingest API key. ' +
			'Accepts application/x-ndjson or application/json content-type. ' +
			'Success and 4xx responses are passed through from Quickwit; lines that fail to parse or match the schema ' +
			'are counted in num_rejected_docs of a 200 response. ' +
			'Upstream 5xx responses are mapped to the standard 503 error contract.',
		ok: NdjsonIngestResponse,
		okDescription: 'Documents accepted for processing',
		security: [{ ingestBearer: [] }],
		errors: [413, 429]
	}),
	requireIngestKey,
	async (c) => {
		const apiKey = c.get('apiKey');
		addLogAttrs(c, { 'rootprint.index.id': apiKey.indexId });
		assertLogKey(apiKey);

		const result = await proxyToQuickwit(
			c,
			`/api/v1/${encodeURIComponent(apiKey.indexId)}/ingest`,
			{ 'content-type': c.req.header('content-type') ?? CONTENT_TYPE_JSON }
		);
		if (result.status === 200) addLogAttrs(c, ingestOutcome(result.bodyBytes));

		const respHeaders: Record<string, string> = {};
		const upstreamCt = result.headers.get('content-type');
		if (upstreamCt) respHeaders['content-type'] = upstreamCt;
		return new Response(result.bodyBytes, { status: result.status, headers: respHeaders });
	}
);
