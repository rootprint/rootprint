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
import { asRecord, isRecord } from '../utils/record.js';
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

function buildSourceParams(
	input: UpdateSourceInput,
	current?: Record<string, unknown>
): Record<string, unknown> {
	switch (input.sourceType) {
		case 'kinesis':
			return {
				...current,
				stream_name: input.streamName,
				...(input.region ? { region: input.region } : {}),
				...(input.endpoint ? { endpoint: input.endpoint } : {})
			};
		case 'file': {
			// Quickwit allows exactly one; spread it to keep settings the form doesn't show.
			const [stored] = (current?.notifications as Record<string, unknown>[] | undefined) ?? [];
			return {
				...current,
				notifications: [
					{
						...stored,
						type: 'sqs',
						queue_url: input.queueUrl,
						message_type: input.messageType
					}
				]
			};
		}
		case 'kafka': {
			const clientParams =
				current && input.clientParams
					? restoreSecrets(input.clientParams, asRecord(current.client_params))
					: input.clientParams;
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

	cfg.params = buildSourceParams(input, current && asRecord(current.params));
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

const textOrNull = (value: unknown): string | null => (typeof value === 'string' ? value : null);

export function projectSource(index: QuickwitIndexMetadata, sourceId: string): SourceDetail {
	const source = index.sources.find((s) => s.sourceId === sourceId);
	if (!source) throw notFound('Source not found');

	const params = asRecord(source.params);
	const notifications = (params.notifications as Array<Record<string, unknown>> | undefined) ?? [];
	const firstNotification = notifications[0] ?? {};
	const hasUnsupportedConfig =
		notifications.length > 1 || notifications.some((n) => n.type !== 'sqs');

	return {
		sourceId: source.sourceId,
		sourceType: source.sourceType,
		enabled: source.enabled,
		inputFormat: source.inputFormat,
		numPipelines: source.numPipelines,
		streamName: textOrNull(params.stream_name),
		region: textOrNull(params.region),
		endpoint: textOrNull(params.endpoint),
		queueUrl: textOrNull(firstNotification.queue_url),
		messageType: textOrNull(firstNotification.message_type),
		topic: textOrNull(params.topic),
		clientLogLevel: textOrNull(params.client_log_level),
		clientParams: isRecord(params.client_params) ? redactSecrets(params.client_params) : null,
		enableBackfillMode:
			typeof params.enable_backfill_mode === 'boolean' ? params.enable_backfill_mode : null,
		vrlScript: source.vrlScript,
		hasUnsupportedConfig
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
