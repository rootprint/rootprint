import { AggregationBuilder } from '@rootprint-io/quickwit-js';
import type {
	AggregationBucket,
	BucketAggregationResult,
	PercentilesAggregationResult,
	SearchResponse,
	TermsOptions
} from '@rootprint-io/quickwit-js';

export function termsAgg(
	field: string,
	size: number,
	options?: Pick<TermsOptions, 'order' | 'aggs'>
) {
	return AggregationBuilder.terms(field, { size, shardSize: size, ...options });
}

/** Quickwit returns buckets as an array, or as an object when the aggregation is `keyed`. */
export function asBuckets(agg: BucketAggregationResult | undefined): AggregationBucket[] {
	const buckets = agg?.buckets;
	if (buckets === undefined) return [];
	return Array.isArray(buckets) ? buckets : Object.values(buckets);
}

export const bucketAgg = (response: SearchResponse | undefined, name: string) =>
	response?.aggregations?.[name] as BucketAggregationResult | undefined;

export const bucketsOf = (response: SearchResponse | undefined, name: string) =>
	asBuckets(bucketAgg(response, name));

/** Buckets of an aggregation nested in `bucket`. */
export const subBuckets = (bucket: AggregationBucket | undefined, name: string) =>
	asBuckets(bucket?.[name] as BucketAggregationResult | undefined);

export const bucketNames = (buckets: AggregationBucket[]): string[] =>
	buckets.map((bucket) => String(bucket.key)).filter((name) => name !== '');

/** Whether the terms aggregation left values out. */
export const isTruncated = (agg: BucketAggregationResult | undefined): boolean =>
	(agg?.sum_other_doc_count ?? 0) > 0;

export const P50 = '50.0';
export const P95 = '95.0';
export const P99 = '99.0';

const finite = (value: unknown): number | null =>
	typeof value === 'number' && Number.isFinite(value) ? value : null;

// Every percentile here, and the service-health average, is over `span_duration_millis`, which is
// floored, so a value p means somewhere in [p, p+1) ms: report the midpoint, which also lets an
// all-sub-ms value read "<1 ms" instead of "0 ms".
export const unfloor = (ms: number | null): number | null => (ms === null ? null : ms + 0.5);

/** Reads the bucket's `pct` percentiles sub-aggregation. */
export const percentile = (bucket: AggregationBucket, percent: string): number | null =>
	unfloor(
		finite((bucket['pct'] as { values?: Record<string, unknown> } | undefined)?.values?.[percent])
	);

export const summaryPercentile = (
	response: SearchResponse,
	name: string,
	percent: string
): number | null => {
	const values = (response.aggregations?.[name] as PercentilesAggregationResult | undefined)
		?.values;
	if (values === undefined || Array.isArray(values)) return null;
	return unfloor(finite(values[percent]));
};

export const metric = (bucket: AggregationBucket, name: string): number | null =>
	finite((bucket[name] as { value?: unknown } | undefined)?.value);
