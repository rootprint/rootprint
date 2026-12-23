import { serviceUnavailable } from '../../utils/http-error.js';
import { quickwitUrl } from './client.js';

const METRICS_PATH = '/metrics';
const FETCH_TIMEOUT_MS = 5000;
const MAX_METRICS_BYTES = 16 * 1024 * 1024;

const unavailable = (message: string, cause?: unknown) =>
	serviceUnavailable(`Quickwit /metrics ${message}`, 'QUICKWIT_METRICS_UNAVAILABLE', cause);

/** Returns Quickwit's Prometheus exposition text. */
export async function fetchQuickwitMetrics(): Promise<string> {
	let res: Response;
	try {
		res = await fetch(quickwitUrl(METRICS_PATH), { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
	} catch (err) {
		throw unavailable('unreachable', err);
	}
	if (!res.ok) throw unavailable(`returned HTTP ${res.status}`);
	const declared = Number(res.headers.get('content-length'));
	if (declared > MAX_METRICS_BYTES) throw unavailable(`body too large (${declared} bytes)`);
	try {
		return await res.text();
	} catch (err) {
		throw unavailable('body unreadable', err);
	}
}
