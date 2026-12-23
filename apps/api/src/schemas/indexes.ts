import * as v from 'valibot';

import { FIELD_VALUES_MAX, MAX_BULK_FILTERS } from '../constants.js';
import { FilterSchema, fieldName } from './filters.js';
import { DisplayModeSchema } from './display-mode.js';
import { IndexIdParams } from '../utils/params.js';
import { intParam, tsEndParam, tsParam } from '../utils/valibot.js';
import { intervalParam, withinBucketCap } from './services.js';

const dedupedStrings = v.pipe(
	v.array(v.pipe(v.string(), v.minLength(1))),
	v.transform((arr) => [...new Set(arr)])
);

export const saveIndexConfigSchema = v.object({
	displayName: v.optional(v.nullable(v.pipe(v.string(), v.maxLength(128)))),
	levelField: v.optional(v.pipe(v.string(), v.minLength(1))),
	messageField: v.optional(v.pipe(v.string(), v.minLength(1))),
	tracebackField: v.optional(v.nullable(v.pipe(v.string(), v.minLength(1)))),
	traceIdField: v.optional(v.pipe(v.string(), v.trim(), fieldName))
});

export type SaveIndexConfigInput = v.InferOutput<typeof saveIndexConfigSchema>;

export const SourceParams = v.object({
	...IndexIdParams.entries,
	sourceId: v.pipe(v.string(), v.minLength(1))
});

export const ToggleSourceBody = v.object({ enabled: v.boolean() });

export const FieldParams = v.object({
	...IndexIdParams.entries,
	field: v.pipe(v.string(), v.minLength(1))
});

/** Required: field discovery is range-scoped, an unbounded `_field_caps` scans every split. */
export const IndexFieldsQuery = v.object({
	startTs: tsParam,
	endTs: tsEndParam
});

/** Required range: the bucket-count check needs both ends. */
export const HistogramQuery = v.pipe(
	v.object({
		q: v.optional(v.string()),
		startTs: tsParam,
		endTs: tsEndParam,
		interval: intervalParam
	}),
	v.check(({ startTs, endTs }) => startTs < endTs, 'startTs must be before endTs'),
	v.check(
		({ startTs, endTs, interval }) => withinBucketCap(endTs - startTs, interval),
		'interval produces too many buckets'
	)
);

export type HistogramQueryInput = v.InferOutput<typeof HistogramQuery>;

export const FieldValuesQuery = v.object({
	q: v.optional(v.string()),
	startTs: v.optional(tsParam),
	endTs: v.optional(tsEndParam),
	limit: v.optional(intParam({ min: 1, max: FIELD_VALUES_MAX, label: 'limit' }))
});

export type FieldValuesQueryInput = v.InferOutput<typeof FieldValuesQuery>;

export const FieldValuesBulkQuery = v.object({
	fields: v.pipe(
		v.string(),
		v.minLength(1),
		v.transform((s) =>
			s
				.split(',')
				.map((x) => x.trim())
				.filter(Boolean)
		),
		v.array(v.pipe(v.string(), v.minLength(1))),
		v.check((arr) => arr.length > 0, 'fields must include at least one field name')
	),
	q: v.optional(v.string()),
	filters: v.optional(
		v.pipe(
			v.string(),
			v.parseJson(),
			v.array(FilterSchema),
			v.maxLength(MAX_BULK_FILTERS, `filters must list at most ${MAX_BULK_FILTERS} filters`)
		)
	),
	startTs: v.optional(tsParam),
	endTs: v.optional(tsEndParam),
	limit: v.optional(intParam({ min: 1, max: FIELD_VALUES_MAX, label: 'limit' }))
});

export type FieldValuesBulkQueryInput = v.InferOutput<typeof FieldValuesBulkQuery>;

export const StatsQuery = v.object({
	startTs: v.optional(tsParam),
	endTs: v.optional(tsParam),
	limit: v.optional(intParam({ min: 1, max: 10000, label: 'limit' }), '5000')
});

export const PutPreferencesBody = v.object({
	displayFields: v.nullable(v.pipe(v.array(v.pipe(v.string(), v.minLength(1))), v.maxLength(100))),
	lineWrap: v.boolean(),
	displayMode: DisplayModeSchema
});

export const FIELD_TYPES = [
	'text',
	'i64',
	'u64',
	'f64',
	'bool',
	'datetime',
	'ip',
	'json',
	'bytes'
] as const;

export const TOKENIZERS = [
	'raw',
	'raw_lowercase',
	'default',
	'en_stem',
	'whitespace',
	'chinese_compatible',
	'lowercase'
] as const;

export const RECORD_OPTIONS = ['basic', 'freq', 'position'] as const;

export const INDEX_MODES = ['dynamic', 'lenient', 'strict'] as const;

export const FAST_PRECISIONS = ['seconds', 'milliseconds', 'microseconds', 'nanoseconds'] as const;

export const DATETIME_OUTPUT_FORMATS = [
	'rfc3339',
	'unix_timestamp_secs',
	'unix_timestamp_millis',
	'unix_timestamp_micros',
	'unix_timestamp_nanos'
] as const;

export const BYTES_FORMATS = ['base64', 'hex'] as const;

const indexId = v.pipe(
	v.string(),
	v.regex(
		/^[a-zA-Z][a-zA-Z0-9_-]{2,254}$/,
		'Index ID must start with a letter and be 3–255 characters (letters, digits, - or _).'
	)
);

const commonFieldOpts = {
	stored: v.optional(v.boolean()),
	indexed: v.optional(v.boolean()),
	fast: v.optional(v.boolean()),
	description: v.optional(v.pipe(v.string(), v.minLength(1), v.maxLength(1024)))
};

const numericFieldOpts = {
	...commonFieldOpts,
	coerce: v.optional(v.boolean())
};

const textField = v.object({
	name: fieldName,
	type: v.literal('text'),
	...commonFieldOpts,
	tokenizer: v.optional(v.picklist(TOKENIZERS)),
	record: v.optional(v.picklist(RECORD_OPTIONS)),
	fieldnorms: v.optional(v.boolean())
});

const jsonField = v.object({
	name: fieldName,
	type: v.literal('json'),
	...commonFieldOpts,
	tokenizer: v.optional(v.picklist(TOKENIZERS)),
	record: v.optional(v.picklist(RECORD_OPTIONS)),
	expandDots: v.optional(v.boolean())
});

const datetimeField = v.object({
	name: fieldName,
	type: v.literal('datetime'),
	...commonFieldOpts,
	inputFormats: v.optional(v.pipe(v.array(v.pipe(v.string(), v.minLength(1))), v.minLength(1))),
	outputFormat: v.optional(v.picklist(DATETIME_OUTPUT_FORMATS)),
	fastPrecision: v.optional(v.picklist(FAST_PRECISIONS))
});

const i64Field = v.object({ name: fieldName, type: v.literal('i64'), ...numericFieldOpts });
const u64Field = v.object({ name: fieldName, type: v.literal('u64'), ...numericFieldOpts });
const f64Field = v.object({ name: fieldName, type: v.literal('f64'), ...numericFieldOpts });
const boolField = v.object({ name: fieldName, type: v.literal('bool'), ...commonFieldOpts });
const ipField = v.object({ name: fieldName, type: v.literal('ip'), ...commonFieldOpts });

const bytesField = v.object({
	name: fieldName,
	type: v.literal('bytes'),
	...commonFieldOpts,
	inputFormat: v.optional(v.picklist(BYTES_FORMATS)),
	outputFormat: v.optional(v.picklist(BYTES_FORMATS))
});

const fieldMapping = v.variant('type', [
	textField,
	i64Field,
	u64Field,
	f64Field,
	boolField,
	datetimeField,
	ipField,
	jsonField,
	bytesField
]);

export type FieldMappingInput = v.InferOutput<typeof fieldMapping>;

const retention = v.object({
	period: v.pipe(v.string(), v.minLength(1, 'Retention period is required.')),
	schedule: v.optional(v.pipe(v.string(), v.minLength(1)))
});

const dynamicMapping = v.object({
	indexed: v.boolean(),
	stored: v.boolean(),
	fast: v.boolean(),
	tokenizer: v.picklist(TOKENIZERS),
	record: v.picklist(RECORD_OPTIONS),
	expandDots: v.boolean()
});

const RESERVED_FIELD_NAMES = new Set(['_source', '_dynamic', '_field_presence']);

export const createIndexSchema = v.pipe(
	v.object({
		indexId,
		indexUri: v.optional(v.pipe(v.string(), v.minLength(1))),
		mode: v.optional(v.picklist(INDEX_MODES)),
		partitionKey: v.optional(v.pipe(v.string(), v.minLength(1))),
		maxNumPartitions: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1))),
		dynamicMapping: v.optional(dynamicMapping),
		timestampField: v.pipe(v.string(), v.minLength(1, 'Timestamp field is required.')),
		fieldMappings: v.pipe(
			v.array(fieldMapping),
			v.minLength(1, 'At least one field mapping is required.')
		),
		defaultSearchFields: v.optional(dedupedStrings),
		tagFields: v.optional(dedupedStrings),
		storeSource: v.optional(v.boolean()),
		indexFieldPresence: v.optional(v.boolean()),
		commitTimeoutSecs: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1))),
		retention: v.optional(retention)
	}),
	v.forward(
		v.check(
			(input) =>
				new Set(input.fieldMappings.map((f) => f.name)).size === input.fieldMappings.length,
			'Field names must be unique.'
		),
		['fieldMappings']
	),
	v.forward(
		v.check(
			(input) => input.fieldMappings.some((f) => f.name === input.timestampField),
			'timestamp_field must reference a defined field.'
		),
		['timestampField']
	),
	v.forward(
		v.check((input) => {
			const field = input.fieldMappings.find((f) => f.name === input.timestampField);
			return !field || field.type === 'datetime';
		}, 'timestamp_field must reference a datetime field.'),
		['timestampField']
	),
	v.forward(
		v.check(
			(input) => input.fieldMappings.every((f) => !RESERVED_FIELD_NAMES.has(f.name)),
			'Field name is reserved by Quickwit.'
		),
		['fieldMappings']
	),
	v.forward(
		v.check(
			(input) => input.maxNumPartitions === undefined || input.partitionKey !== undefined,
			'maxNumPartitions requires partitionKey.'
		),
		['maxNumPartitions']
	)
);

export type CreateIndexInput = v.InferOutput<typeof createIndexSchema>;

export const updateQuickwitConfigSchema = v.pipe(
	v.object({
		mode: v.picklist(INDEX_MODES),
		dynamicMapping: v.nullable(dynamicMapping),
		partitionKey: v.nullable(v.pipe(v.string(), v.minLength(1))),
		maxNumPartitions: v.nullable(v.pipe(v.number(), v.integer(), v.minValue(1))),
		defaultSearchFields: dedupedStrings,
		tagFields: dedupedStrings,
		storeSource: v.boolean(),
		indexFieldPresence: v.boolean(),
		commitTimeoutSecs: v.nullable(v.pipe(v.number(), v.integer(), v.minValue(1))),
		retention: v.nullable(retention),
		newFieldMappings: v.array(fieldMapping)
	}),
	v.forward(
		v.check(
			(input) =>
				new Set(input.newFieldMappings.map((f) => f.name)).size === input.newFieldMappings.length,
			'Field names must be unique.'
		),
		['newFieldMappings']
	),
	v.forward(
		v.check(
			(input) => input.newFieldMappings.every((f) => !RESERVED_FIELD_NAMES.has(f.name)),
			'Field name is reserved by Quickwit.'
		),
		['newFieldMappings']
	),
	v.forward(
		v.check(
			(input) => input.maxNumPartitions === null || input.partitionKey !== null,
			'maxNumPartitions requires partitionKey.'
		),
		['maxNumPartitions']
	)
);

export type UpdateQuickwitConfigInput = v.InferOutput<typeof updateQuickwitConfigSchema>;
