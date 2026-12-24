import type { Context } from 'hono';

import { config } from '../../config.js';
import { badRequest, serviceUnavailable } from '../../utils/http-error.js';
import { asRecord } from '../../utils/record.js';
import { quickwitUrl } from './client.js';

type ProxyResult = {
	status: number;
	headers: Headers;
	bodyBytes: ArrayBuffer;
};

/** Quickwit reports errors as `{message}` JSON; anything else is surfaced as clipped raw text. */
export function readUpstreamMessage(bodyBytes: ArrayBuffer, fallback: string): string {
	const text = new TextDecoder().decode(bodyBytes);
	if (!text) return fallback;
	try {
		const { message } = asRecord(JSON.parse(text));
		if (typeof message === 'string') return message;
	} catch {
		// body was not JSON; fall through to raw text
	}
	return text.slice(0, 512);
}

const upstreamUnavailable = (cause: unknown) =>
	serviceUnavailable('Upstream unavailable', 'UPSTREAM_UNAVAILABLE', cause);

/** Streams the request body to Quickwit, forwarding its content-length and content-encoding. */
export async function proxyToQuickwit(
	c: Context,
	path: string,
	headers: Record<string, string>
): Promise<ProxyResult> {
	const reqBody = c.req.raw.body;
	const contentLength = c.req.header('content-length');
	const contentEncoding = c.req.header('content-encoding');
	// Quickwit answers 200 with num_docs_for_processing: 0 to an empty body, which reads as success.
	if (!reqBody || (contentLength && Number(contentLength) === 0)) {
		throw badRequest('Request body is required', 'EMPTY_BODY');
	}

	let upstream: Response;
	try {
		upstream = await fetch(quickwitUrl(path), {
			method: 'POST',
			headers: {
				...headers,
				...(contentLength ? { 'content-length': contentLength } : {}),
				...(contentEncoding ? { 'content-encoding': contentEncoding } : {})
			},
			body: reqBody,
			duplex: 'half',
			signal: AbortSignal.timeout(config.ingestProxyTimeoutMs)
		} as RequestInit);
	} catch (err) {
		throw upstreamUnavailable(err);
	}

	if (upstream.status >= 500) {
		// Quickwit answers some client faults (an empty OTLP request) with 500; its message says which.
		const detail = await upstream.arrayBuffer().then(
			(bytes) => readUpstreamMessage(bytes, ''),
			() => ''
		);
		throw upstreamUnavailable(
			new Error(`Quickwit returned HTTP ${upstream.status}${detail ? `: ${detail}` : ''}`)
		);
	}
	// The timeout signal stays armed while the body streams, so an abort here must still read as 503.
	let bodyBytes: ArrayBuffer;
	try {
		bodyBytes = await upstream.arrayBuffer();
	} catch (err) {
		throw upstreamUnavailable(err);
	}
	return { status: upstream.status, headers: upstream.headers, bodyBytes };
}
