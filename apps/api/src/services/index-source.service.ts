import {
	QuickwitError,
	QuickwitErrorCode,
	type QuickwitClient,
	type SourceConfig,
	type SourceConfigRequest
} from '@rootprint-io/quickwit-js';

import type { IndexSource, SourceDetail } from '../types.js';
import type { QuickwitIndexMetadata } from './quickwit-index.service.js';
import { conflict, notFound } from '../utils/http-error.js';
import { withNotFound } from '../lib/quickwit/errors.js';
import type { CreateSourceInput, UpdateSourceInput } from '../schemas/sources.js';
import { getIndex as qwGetIndex } from './quickwit-index.service.js';

const QUICKWIT_SOURCE_CONFIG_VERSION = '0.9';

export async function setSourceEnabled(
	qw: QuickwitClient,
	indexId: string,
	sourceId: string,
	enabled: boolean
): Promise<void> {
	await withNotFound(() => qw.index(indexId).toggleSource(sourceId, enabled), 'Source not found');
}

export async function deleteSource(
	qw: QuickwitClient,
	indexId: string,
	sourceId: string
): Promise<void> {
	await withNotFound(() => qw.index(indexId).deleteSource(sourceId), 'Source not found');
}

// The editor can represent exactly one SQS notification. Never flatten a different configuration.
function singleSqsNotification(params: Record<string, unknown>) {
	const notifications = params.notifications as Record<string, unknown>[] | undefined;
	return notifications?.length === 1 && notifications[0]?.type === 'sqs' ? notifications[0] : null;
}

function buildSourceParams(
	input: UpdateSourceInput,
	current?: Record<string, unknown>
): Record<string, unknown> {
	switch (input.sourceType) {
		case 'kinesis': {
			const { region: _region, endpoint: _endpoint, ...params } = current ?? {};
			return {
				...params,
				stream_name: input.streamName,
				...(input.region ? { region: input.region } : {}),
				...(input.endpoint ? { endpoint: input.endpoint } : {})
			};
		}
		case 'file': {
			const notification = current && singleSqsNotification(current);
			if (current && !notification) {
				throw conflict(
					'Rootprint can only edit file sources with a single SQS notification.',
					'UNSUPPORTED_SOURCE_CONFIG'
				);
			}
			return {
				...current,
				notifications: [
					{
						...notification,
						type: 'sqs',
						queue_url: input.queueUrl,
						message_type: input.messageType
					}
				]
			};
		}
		case 'kafka': {
			const stored =
				current?.client_params != null &&
				typeof current.client_params === 'object' &&
				!Array.isArray(current.client_params)
					? (current.client_params as Record<string, unknown>)
					: {};
			const clientParams = input.clientParams
				? current
					? restoreSecrets(input.clientParams, stored)
					: input.clientParams
				: undefined;
			return {
				topic: input.topic,
				...(input.clientLogLevel ? { client_log_level: input.clientLogLevel } : {}),
				...(clientParams ? { client_params: clientParams } : {}),
				enable_backfill_mode: input.enableBackfillMode ?? false
			};
		}
	}
}

function toSourceConfigRequest(
	sourceId: string,
	input: UpdateSourceInput,
	current?: SourceConfig
): SourceConfigRequest {
	const cfg: Record<string, unknown> = { ...current };
	cfg.version = QUICKWIT_SOURCE_CONFIG_VERSION;
	cfg.source_id = sourceId;
	cfg.source_type = input.sourceType;
	if (current) cfg.enabled = current.enabled ?? true;

	if (input.inputFormat) cfg.input_format = input.inputFormat;
	else delete cfg.input_format;

	if (input.numPipelines) cfg.num_pipelines = input.numPipelines;
	else delete cfg.num_pipelines;

	if (input.vrlScript) cfg.transform = { ...current?.transform, script: input.vrlScript };
	else delete cfg.transform;

	cfg.params = buildSourceParams(
		input,
		current ? ((current.params ?? {}) as Record<string, unknown>) : undefined
	);
	return cfg as unknown as SourceConfigRequest;
}

export async function createSource(
	qw: QuickwitClient,
	indexId: string,
	input: CreateSourceInput
): Promise<IndexSource> {
	let created: SourceConfig;
	try {
		created = await qw.index(indexId).createSource(toSourceConfigRequest(input.sourceId, input));
	} catch (err) {
		if (
			err instanceof QuickwitError &&
			(err.code === QuickwitErrorCode.CONFLICT || /already (exists|used)/i.test(err.message))
		) {
			throw conflict('A source with this ID already exists.', 'SOURCE_EXISTS', [
				{ path: 'sourceId', message: 'A source with this ID already exists.' }
			]);
		}
		throw err;
	}

	return {
		sourceId: created.source_id,
		sourceType: created.source_type,
		enabled: created.enabled ?? true
	};
}

const SECRET_MASK = '••••••';
const SECRET_KEY = /password|secret/i;

function redactSecrets(params: Record<string, unknown>): Record<string, unknown> {
	const out: Record<string, unknown> = {};
	for (const [key, value] of Object.entries(params)) {
		out[key] = SECRET_KEY.test(key) ? SECRET_MASK : value;
	}
	return out;
}

// Swap masked values back to the stored secret so editing other fields doesn't clobber it.
function restoreSecrets(
	incoming: Record<string, unknown>,
	stored: Record<string, unknown>
): Record<string, unknown> {
	const out: Record<string, unknown> = {};
	for (const [key, value] of Object.entries(incoming)) {
		if (value === SECRET_MASK) {
			if (key in stored) out[key] = stored[key];
		} else {
			out[key] = value;
		}
	}
	return out;
}

export function projectSource(index: QuickwitIndexMetadata, sourceId: string): SourceDetail {
	const source = index.sources.find((s) => s.sourceId === sourceId);
	if (!source) throw notFound('Source not found');

	const params = (source.params ?? {}) as Record<string, unknown>;
	const notification = singleSqsNotification(params);

	const clientParams =
		params.client_params != null &&
		typeof params.client_params === 'object' &&
		!Array.isArray(params.client_params)
			? redactSecrets(params.client_params as Record<string, unknown>)
			: null;

	return {
		sourceId: source.sourceId,
		sourceType: source.sourceType,
		enabled: source.enabled,
		inputFormat: source.inputFormat,
		numPipelines: source.numPipelines,
		streamName: typeof params.stream_name === 'string' ? params.stream_name : null,
		region: typeof params.region === 'string' ? params.region : null,
		endpoint: typeof params.endpoint === 'string' ? params.endpoint : null,
		queueUrl: typeof notification?.queue_url === 'string' ? notification.queue_url : null,
		messageType: typeof notification?.message_type === 'string' ? notification.message_type : null,
		topic: typeof params.topic === 'string' ? params.topic : null,
		clientLogLevel: typeof params.client_log_level === 'string' ? params.client_log_level : null,
		clientParams,
		enableBackfillMode:
			typeof params.enable_backfill_mode === 'boolean' ? params.enable_backfill_mode : null,
		vrlScript: source.vrlScript,
		hasUnsupportedConfig: source.sourceType === 'file' && !notification
	};
}

async function getRawSourceConfig(
	qw: QuickwitClient,
	indexId: string,
	sourceId: string
): Promise<SourceConfig> {
	const meta = await qw.getIndex(indexId);
	const source = (meta.sources ?? []).find((s) => s.source_id === sourceId);
	if (!source) throw notFound('Source not found');
	return source;
}

export async function updateSource(
	qw: QuickwitClient,
	indexId: string,
	sourceId: string,
	input: UpdateSourceInput
): Promise<SourceDetail> {
	const current = await getRawSourceConfig(qw, indexId, sourceId);
	if (current.source_type !== input.sourceType) {
		throw conflict('Source type cannot be changed.', 'SOURCE_TYPE_MISMATCH');
	}
	await withNotFound(
		() => qw.index(indexId).updateSource(sourceId, toSourceConfigRequest(sourceId, input, current)),
		'Source not found'
	);
	const index = await qwGetIndex(qw, indexId);
	if (!index) throw notFound('Index not found');
	return projectSource(index, sourceId);
}

export async function resetSourceCheckpoint(
	qw: QuickwitClient,
	indexId: string,
	sourceId: string
): Promise<void> {
	await withNotFound(() => qw.index(indexId).resetSourceCheckpoint(sourceId), 'Source not found');
}
