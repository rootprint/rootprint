import { isAPIError } from 'better-auth/api';
import type { ApiErrorDetail } from '../types.js';
import { asRecord } from './record.js';

export class HttpError extends Error {
	constructor(
		public readonly statusCode: number,
		public readonly code: string,
		message: string,
		public readonly details?: ApiErrorDetail[],
		public readonly retryAfter?: number | string,
		options?: ErrorOptions
	) {
		super(message, options);
		this.name = 'HttpError';
	}
}

/** A client may see this error's message: any 4xx, or a 5xx that `retryAfter` marks transient. */
export function isPublicError(err: HttpError): boolean {
	return err.statusCode < 500 || err.retryAfter != null;
}

export const badRequest = (message: string, code = 'BAD_REQUEST', details?: ApiErrorDetail[]) =>
	new HttpError(400, code, message, details);
export const unauthorized = (message: string, code = 'UNAUTHORIZED') =>
	new HttpError(401, code, message);
export const forbidden = (message: string, code = 'FORBIDDEN') => new HttpError(403, code, message);
export const notFound = (message: string, code = 'NOT_FOUND') => new HttpError(404, code, message);
export const conflict = (message: string, code = 'CONFLICT', details?: ApiErrorDetail[]) =>
	new HttpError(409, code, message, details);
export const unsupportedMediaType = (message: string, code: string) =>
	new HttpError(415, code, message);
export const unprocessable = (message: string, code: string) => new HttpError(422, code, message);
export const tooManyRequests = (message: string, code: string, retryAfter?: number) =>
	new HttpError(429, code, message, undefined, retryAfter);
export const internal = (message: string, cause?: unknown) =>
	new HttpError(500, 'INTERNAL', message, undefined, undefined, { cause });

const UPSTREAM_RETRY_AFTER_SECONDS = 5;

/**
 * Retry-After marks this error transient, so onError returns `message` to the client
 * and logs at warn. The message must be safe to expose: no URLs, hostnames or upstream bodies.
 */
export const serviceUnavailable = (message: string, code: string, cause?: unknown) =>
	new HttpError(503, code, message, undefined, UPSTREAM_RETRY_AFTER_SECONDS, { cause });

function isUniqueViolation(err: unknown): boolean {
	const { code, cause } = asRecord(err);
	return code === '23505' || asRecord(cause).code === '23505';
}

export function fromAuthApiError(err: unknown, fallback: string): HttpError {
	if (isAPIError(err)) {
		return new HttpError(err.statusCode, 'AUTH_API_ERROR', err.body?.message || fallback);
	}
	throw err;
}

export async function withUniqueViolation<T>(
	message: string,
	code: string,
	fn: () => Promise<T>
): Promise<T> {
	try {
		return await fn();
	} catch (err) {
		if (isUniqueViolation(err)) throw conflict(message, code);
		throw err;
	}
}
