import type { FieldMapping, IndexMetadata, QuickwitClient } from '@rootprint-io/quickwit-js';
import { NotFoundError, isFastFieldEnabled } from '@rootprint-io/quickwit-js';
import type { DynamicMapping } from '../types.js';
import type { IndexField } from '../schemas/responses/indexes.js';

export type QuickwitSource = {
	sourceId: string;
	sourceType: string;
	enabled: boolean;
	inputFormat: string | null;
	numPipelines: number | null;
	params: unknown | null;
	vrlScript: string | null;
};

export type QuickwitIndexMetadata = {
	indexId: string;
	indexUri: string | null;
	mode: string | null;
	partitionKey: string | null;
	maxNumPartitions: number | null;
	dynamicMapping: DynamicMapping | null;
	timestampField: string | null;
	indexFieldPresence: boolean | null;
	storeSource: boolean | null;
	tagFields: string[] | null;
	defaultSearchFields: string[] | null;
	commitTimeoutSecs: number | null;
	retention: { period: string; schedule: string | null } | null;
	fields: IndexField[];
	sources: QuickwitSource[];
};

export function normalizeDynamicMapping(
	dm: Record<string, unknown> | undefined | null
): DynamicMapping | null {
	if (!dm) return null;
	return {
		indexed: (dm.indexed as boolean | undefined) ?? true,
		stored: (dm.stored as boolean | undefined) ?? true,
		fast: dm.fast === undefined ? true : dm.fast !== false,
		tokenizer: (dm.tokenizer as string | undefined) ?? 'raw',
		record: (dm.record as string | undefined) ?? 'basic',
		expandDots: (dm.expand_dots as boolean | undefined) ?? true
	};
}

function flattenFieldMappings(mappings: FieldMapping[], prefix = ''): IndexField[] {
	const result: IndexField[] = [];
	for (const f of mappings) {
		const fullName = prefix ? `${prefix}.${f.name}` : f.name;
		if (f.type === 'object' && f.field_mappings) {
			result.push(...flattenFieldMappings(f.field_mappings, fullName));
		} else {
			result.push({
				name: fullName,
				type: f.type,
				fast: isFastFieldEnabled(f),
				indexed: f.indexed !== false,
				description: f.description ?? null
			});
		}
	}
	return result;
}

function normalizeRetention(
	r: { period?: string; schedule?: string } | undefined | null
): { period: string; schedule: string | null } | null {
	if (!r || typeof r.period !== 'string') return null;
	return { period: r.period, schedule: r.schedule ?? null };
}

function normalizeIndexMetadata(meta: IndexMetadata): QuickwitIndexMetadata {
	const cfg = meta.index_config;
	const doc = cfg.doc_mapping;
	const sources: QuickwitSource[] = (meta.sources ?? []).map((s) => ({
		sourceId: s.source_id,
		sourceType: s.source_type,
		enabled: s.enabled ?? true,
		inputFormat: s.input_format ?? null,
		numPipelines: 'num_pipelines' in s ? (s.num_pipelines ?? null) : null,
		params: s.params ?? null,
		vrlScript: s.transform?.script ?? null
	}));

	return {
		indexId: cfg.index_id,
		indexUri: cfg.index_uri ?? null,
		mode: doc.mode ?? null,
		partitionKey: doc.partition_key ?? null,
		maxNumPartitions: doc.max_num_partitions ?? null,
		dynamicMapping: normalizeDynamicMapping(doc.dynamic_mapping),
		timestampField: doc.timestamp_field ?? null,
		indexFieldPresence: doc.index_field_presence ?? null,
		storeSource: doc.store_source ?? null,
		tagFields: doc.tag_fields ?? null,
		defaultSearchFields: cfg.search_settings?.default_search_fields ?? null,
		commitTimeoutSecs: cfg.indexing_settings?.commit_timeout_secs ?? null,
		retention: normalizeRetention(cfg.retention),
		fields: flattenFieldMappings(doc.field_mappings ?? []),
		sources
	};
}

export async function listIndexIds(qw: QuickwitClient): Promise<string[]> {
	const indexes = await qw.listIndexes();
	return indexes.map((index) => index.index_config.index_id);
}

export async function getIndex(
	qw: QuickwitClient,
	indexId: string
): Promise<QuickwitIndexMetadata | null> {
	try {
		return normalizeIndexMetadata(await qw.getIndex(indexId));
	} catch (e) {
		if (e instanceof NotFoundError) return null;
		throw e;
	}
}
