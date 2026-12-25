import type { DestinationType } from '../schemas/alert-destinations.js';

const SEND_TIMEOUT_MS = 10_000;

/** Slack answers a failure with a short code such as `no_service`; any other body stays hidden. */
const SLACK_ERROR_CODE = /^[a-z_]{1,64}$/;

/** The webhook JSON minus `version`. Receivers depend on it, so fields are only ever added. */
export type AlertMessage = {
	/** Stays the same across retries, so a receiver can drop a repeat. */
	id: string;
	event: 'test';
	createdAt: string;
	text: string;
	url: string;
};

export type SendResult = { ok: true } | { ok: false; reason: string };

function escapeSlack(text: string): string {
	return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function payloadFor(type: DestinationType, message: AlertMessage): unknown {
	if (type === 'webhook') return { version: 1, ...message };
	return { text: `${escapeSlack(message.text)}\n<${message.url}|Open Rootprint>` };
}

function failureReason(host: string, err: unknown): string {
	if (err instanceof Error) {
		if (err.name === 'TimeoutError') {
			return `${host} did not answer within ${SEND_TIMEOUT_MS / 1000} seconds`;
		}
		if ('code' in err && err.code === 'UnexpectedRedirect') {
			return `${host} redirected the request; use the final URL`;
		}
	}
	return `Could not reach ${host}`;
}

/**
 * Makes one attempt and never throws for a failed delivery. The URL is a secret and Bun puts it in
 * its fetch errors, so a caught error is reduced to a reason here and must not be logged.
 */
export async function sendToDestination(
	destination: { type: DestinationType; url: string },
	message: AlertMessage
): Promise<SendResult> {
	const { host } = new URL(destination.url);
	let res: Response;
	try {
		res = await fetch(destination.url, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', 'User-Agent': 'rootprint' },
			body: JSON.stringify(payloadFor(destination.type, message)),
			redirect: 'error',
			signal: AbortSignal.timeout(SEND_TIMEOUT_MS)
		});
	} catch (err) {
		return { ok: false, reason: failureReason(host, err) };
	}

	if (res.ok) return { ok: true };
	let reason = `${host} answered HTTP ${res.status}`;
	if (destination.type === 'slack') {
		const code = (await res.text().catch(() => '')).trim();
		if (SLACK_ERROR_CODE.test(code)) reason += ` (${code})`;
	}
	return { ok: false, reason };
}
