import type { ReadonlyURL, ReadonlyURLSearchParams } from '$app/state';
import { FILTER_FIELD_PATTERN } from 'api/query';
import type { Filter, ParsedQuery, SortDirection, TimeRange } from '#lib/types.js';
import { isPreset, type Preset } from '#lib/utils/time-range.js';

const DEFAULTS = {
	query: '',
	timeRangePreset: '15m' as Preset,
	sortDirection: 'desc' as SortDirection
};

export function paramOneOf<T extends string>(
	value: string | null,
	options: readonly T[]
): T | null {
	return options.includes(value as T) ? (value as T) : null;
}

/** A non-negative integer, or null for anything else (missing, blank, fractional, negative). */
export function paramWholeNumber(value: string | null): number | null {
	if (value === null || value.trim() === '') return null;
	const n = Number(value);
	return Number.isInteger(n) && n >= 0 ? n : null;
}

/** Writes `from`/`to` for a range, dropping a stale `to` when switching to a preset. */
export function setTimeRangeParams(params: URLSearchParams, range: TimeRange): void {
	params.delete('to');
	if (range.type === 'relative') {
		params.set('from', range.preset);
	} else {
		params.set('from', String(range.start));
		params.set('to', String(range.end));
	}
}

function encodeFilter(f: Filter): string {
	return `${f.exclude ? '-' : ''}${f.field}:${f.value}`;
}

/**
 * Stable identity string for a Filter. Used as `{#each}` keys and cache-key
 * fragments. Prefixes `+`/`-` so include vs exclude on the same field+value
 * never collide. Intentionally different from `encodeFilter`, which is URL-shaped.
 */
export function filterKey(f: Filter): string {
	return `${f.exclude ? '-' : '+'}${f.field}:${f.value}`;
}

function decodeFilter(raw: string): Filter | null {
	let s = raw;
	let exclude = false;
	if (s.startsWith('-')) {
		exclude = true;
		s = s.slice(1);
	}
	const colon = s.indexOf(':');
	if (colon <= 0) return null;
	const field = s.slice(0, colon);
	const value = s.slice(colon + 1);
	if (!FILTER_FIELD_PATTERN.test(field) || value === '') return null;
	return { field, value, exclude };
}

export function serialize(state: ParsedQuery): URLSearchParams {
	const params = new URLSearchParams();

	if (state.index !== null) {
		params.set('index', state.index);
	}

	if (state.query !== DEFAULTS.query) {
		params.set('q', state.query);
	}

	if (state.timeRange.type === 'relative') {
		if (state.timeRange.preset !== DEFAULTS.timeRangePreset) {
			params.set('from', state.timeRange.preset);
		}
	} else {
		params.set('from', String(state.timeRange.start));
		params.set('to', String(state.timeRange.end));
	}

	if (state.sortDirection !== DEFAULTS.sortDirection) {
		params.set('sort', state.sortDirection);
	}

	for (const filter of state.filters) {
		params.append('f', encodeFilter(filter));
	}

	return params;
}

/** Reads only `from`/`to`, so a load function using it doesn't rerun on unrelated params. */
export function parseTimeRange(params: ReadonlyURLSearchParams): TimeRange {
	const from = params.get('from');
	const to = params.get('to');

	const fromNum = from !== null && from !== '' ? Number(from) : NaN;
	const toNum = to !== null && to !== '' ? Number(to) : NaN;

	// Floored, not rejected: the API's TimeRangeSchema requires integer epoch seconds, but a
	// fractional bookmark should still search its intended window.
	if (Number.isFinite(fromNum) && Number.isFinite(toNum) && fromNum >= 0 && fromNum < toNum) {
		return { type: 'absolute', start: Math.floor(fromNum), end: Math.ceil(toNum) };
	}
	if (from !== null && isPreset(from)) return { type: 'relative', preset: from };
	return { type: 'relative', preset: DEFAULTS.timeRangePreset };
}

export function deserialize(params: ReadonlyURLSearchParams): ParsedQuery {
	const index = params.get('index');
	const query = params.get('q') ?? DEFAULTS.query;
	const timeRange = parseTimeRange(params);

	const sort = params.get('sort');
	const sortDirection = sort === 'asc' || sort === 'desc' ? sort : DEFAULTS.sortDirection;

	const filters: Filter[] = [];
	for (const raw of params.getAll('f')) {
		const parsed = decodeFilter(raw);
		if (parsed) filters.push(parsed);
	}

	return { index, query, timeRange, sortDirection, filters };
}

/** Merge a partial query update into existing URL params, returning the new search string. */
export function buildQueryUrl(
	current: ReadonlyURLSearchParams,
	partial: Partial<ParsedQuery>,
	fold = current.get('fold') === '1'
): string {
	const prev = deserialize(current);
	const merged: ParsedQuery = { ...prev, ...partial };
	const params = serialize(merged);
	// `fold` is display-only and is not part of ParsedQuery; keep it across navigations.
	if (fold) params.set('fold', '1');
	const str = params.toString();
	return str ? `?${str}` : '?';
}

/** A fresh param set holding only the current `from`/`to`, for links that keep the time range. */
export function timeRangeParams(current: ReadonlyURL): URLSearchParams {
	const params = new URLSearchParams();
	for (const key of ['from', 'to']) {
		const value = current.searchParams.get(key);
		if (value !== null) params.set(key, value);
	}
	return params;
}

/** The Services catalog, or one service's page, keeping the current time range. */
export function servicesHref(
	current: ReadonlyURL,
	service: string | null,
	tab: string | null = null
): string {
	const params = timeRangeParams(current);
	if (tab !== null) params.set('tab', tab);
	const path = service === null ? '/services' : `/services/${encodeURIComponent(service)}`;
	const query = params.toString();
	return query ? `${path}?${query}` : path;
}
