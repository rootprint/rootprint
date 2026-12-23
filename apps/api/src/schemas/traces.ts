import * as v from 'valibot';

import {
	EXPLORE_PAGE_SIZE,
	EXPLORE_SORTS,
	EXPLORE_STATUSES,
	MAX_EXPLORE_LIMIT,
	MAX_EXPLORE_OFFSET
} from '../constants.js';
import { boolParam, intParam } from '../utils/valibot.js';
import { intervalParam, operationParam, spanScopeEntries, withinBucketCap } from './services.js';

// Rejects the all-zeros id: OTLP writes it on logs that carry no trace context.
const TRACE_ID_RE = /^(?!0{32}$)[0-9a-f]{32}$/;

export function isTraceId(value: unknown): value is string {
	return typeof value === 'string' && TRACE_ID_RE.test(value);
}

export const TraceParams = v.object({
	traceId: v.pipe(
		v.string(),
		v.regex(
			TRACE_ID_RE,
			'Expected a 32-character lowercase hexadecimal trace id that is not all zeros'
		)
	)
});

const MAX_QUERY_CHARS = 2_000;

const exploreFilterEntries = {
	...spanScopeEntries,
	operation: operationParam,
	minMs: v.optional(intParam({ min: 0, label: 'minMs' })),
	maxMs: v.optional(intParam({ min: 1, label: 'maxMs' })),
	status: v.optional(v.picklist(EXPLORE_STATUSES), 'all'),
	root: v.optional(boolParam),
	q: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(MAX_QUERY_CHARS)))
};

export const ExploreSpansQuery = v.object({
	...exploreFilterEntries,
	sort: v.optional(v.picklist(EXPLORE_SORTS), '-start'),
	limit: v.optional(
		intParam({ min: 1, max: MAX_EXPLORE_LIMIT, label: 'limit' }),
		String(EXPLORE_PAGE_SIZE)
	),
	offset: v.optional(intParam({ min: 0, max: MAX_EXPLORE_OFFSET, label: 'offset' }), '0')
});
export type ExploreSpansInput = v.InferOutput<typeof ExploreSpansQuery>;
export type ExploreFilters = Omit<ExploreSpansInput, 'sort' | 'limit' | 'offset'>;

export const ExploreOverviewQuery = v.pipe(
	v.object({ ...exploreFilterEntries, interval: intervalParam }),
	v.check(
		(input) => withinBucketCap(input.endTs - input.startTs, input.interval),
		'interval produces too many buckets'
	)
);
export type ExploreOverviewInput = v.InferOutput<typeof ExploreOverviewQuery>;
