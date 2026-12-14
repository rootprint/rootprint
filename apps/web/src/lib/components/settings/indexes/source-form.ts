import { SOURCE_INPUT_FORMATS, FILE_MESSAGE_TYPES, KAFKA_LOG_LEVELS } from 'api/schemas';
import type { UpdateSourceInput } from 'api/schemas';
import type { SourceDetail } from 'api/types';
import { isPlainObject } from '#lib/utils/object.js';

type SourceType = UpdateSourceInput['sourceType'];
type InputFormat = (typeof SOURCE_INPUT_FORMATS)[number];
type MessageType = (typeof FILE_MESSAGE_TYPES)[number];
type KafkaLogLevel = (typeof KAFKA_LOG_LEVELS)[number];

export type EditableSource = SourceDetail & { sourceType: SourceType };

export function isEditableSource(source: SourceDetail): source is EditableSource {
	const { sourceType, hasUnsupportedConfig } = source;
	return (
		!hasUnsupportedConfig &&
		!isManagedSource(source) &&
		(sourceType === 'kinesis' || sourceType === 'file' || sourceType === 'kafka')
	);
}

// Quickwit's S3+SQS ingestion is a `file` source; show it as "SQS" to users.
export function sourceTypeLabel(type: string): string {
	return type === 'file' ? 'SQS' : type;
}

// Quickwit's built-in sources (`_ingest-api-source`, `_ingest-cli-source`) use
// the `ingest-api` / `ingest-cli` source types and reserve `_`-prefixed IDs.
// They cannot be deleted or disabled, so the UI hides destructive actions.
export function isManagedSource(source: { sourceId: string; sourceType: string }): boolean {
	return (
		source.sourceType === 'ingest-api' ||
		source.sourceType === 'ingest-cli' ||
		source.sourceId.startsWith('_')
	);
}

export type SourceFormState = {
	sourceId: string;
	sourceType: SourceType;
	inputFormat: '' | InputFormat;
	numPipelines: string;
	vrlScript: string;
	// kinesis
	streamName: string;
	awsTarget: 'region' | 'endpoint';
	region: string;
	endpoint: string;
	// file
	queueUrl: string;
	messageType: MessageType;
	// kafka
	topic: string;
	clientLogLevel: '' | KafkaLogLevel;
	clientParamsJson: string;
	enableBackfillMode: boolean;
};

export function emptySourceForm(): SourceFormState {
	return {
		sourceId: '',
		sourceType: 'kinesis',
		inputFormat: '',
		numPipelines: '',
		vrlScript: '',
		streamName: '',
		awsTarget: 'region',
		region: '',
		endpoint: '',
		queueUrl: '',
		messageType: 's3_notification',
		topic: '',
		clientLogLevel: '',
		clientParamsJson: '',
		enableBackfillMode: false
	};
}

// Parse the kafka client_params JSON textarea into an object for the API.
// Empty/whitespace -> no params (undefined). Must be a plain JSON object,
// never an array or scalar.
function parseClientParams(
	text: string
): { value: Record<string, unknown> | undefined } | { error: string } {
	const trimmed = text.trim();
	if (trimmed === '') return { value: undefined };
	let parsed: unknown;
	try {
		parsed = JSON.parse(trimmed);
	} catch {
		return { error: 'Client params must be valid JSON.' };
	}
	if (!isPlainObject(parsed)) {
		return { error: 'Client params must be a JSON object.' };
	}
	return { value: parsed };
}

export function sourceDetailToForm(detail: EditableSource): SourceFormState {
	return {
		sourceId: detail.sourceId,
		sourceType: detail.sourceType,
		inputFormat: (detail.inputFormat as InputFormat | null) ?? '',
		numPipelines: detail.numPipelines != null ? String(detail.numPipelines) : '',
		vrlScript: detail.vrlScript ?? '',
		streamName: detail.streamName ?? '',
		awsTarget: detail.endpoint ? 'endpoint' : 'region',
		region: detail.region ?? '',
		endpoint: detail.endpoint ?? '',
		queueUrl: detail.queueUrl ?? '',
		messageType: (detail.messageType as MessageType | null) ?? 's3_notification',
		topic: detail.topic ?? '',
		clientLogLevel: (detail.clientLogLevel as KafkaLogLevel | null) ?? '',
		clientParamsJson: detail.clientParams ? JSON.stringify(detail.clientParams, null, 2) : '',
		enableBackfillMode: detail.enableBackfillMode ?? false
	};
}

function commonFields(form: SourceFormState) {
	return {
		inputFormat: form.inputFormat === '' ? undefined : form.inputFormat,
		numPipelines: form.numPipelines.trim() === '' ? undefined : Number(form.numPipelines),
		vrlScript: form.vrlScript.trim() === '' ? undefined : form.vrlScript
	};
}

// Creation also supplies the immutable sourceId.
export function parseSourceForm(form: SourceFormState): UpdateSourceInput | { error: string } {
	const common = commonFields(form);
	switch (form.sourceType) {
		case 'kinesis':
			return {
				...common,
				sourceType: 'kinesis',
				streamName: form.streamName.trim(),
				region:
					form.awsTarget === 'region' && form.region.trim() !== '' ? form.region.trim() : undefined,
				endpoint:
					form.awsTarget === 'endpoint' && form.endpoint.trim() !== ''
						? form.endpoint.trim()
						: undefined
			};
		case 'file':
			return {
				...common,
				sourceType: 'file',
				queueUrl: form.queueUrl.trim(),
				messageType: form.messageType
			};
		case 'kafka': {
			const params = parseClientParams(form.clientParamsJson);
			if ('error' in params) return params;
			return {
				...common,
				sourceType: 'kafka',
				topic: form.topic.trim(),
				clientLogLevel: form.clientLogLevel === '' ? undefined : form.clientLogLevel,
				clientParams: params.value,
				enableBackfillMode: form.enableBackfillMode
			};
		}
	}
}
