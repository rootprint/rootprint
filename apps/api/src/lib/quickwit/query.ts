import type { Filter } from '../../types.js';

// `<`, `>` and `=` are range operators to Quickwit's parser; a JVM `Foo.<init>` span name hits them.
const ESCAPE_TRIGGER_RE = /[\s:()[\]{}!+\-~^"\\*?/&|<>=]/;

// What Quickwit's grammar reads as syntax inside a field name; escaped, they match the literal key.
const FIELD_SPECIAL_RE = /[\s:()[\]{}'"!+^*`\\]/g;
/**
 * Field names a filter can target, dynamic JSON keys included. The URL form `-field:value` reserves a
 * leading `-` and the first `:`, Quickwit never matches a key holding `\`, and whitespace other than
 * a space or tab is untested.
 */
export const FILTER_FIELD_PATTERN = /^(?!-)(?:[^\s:\\]|[ \t]){1,255}$/;

export function escapeFilterValue(value: string): string {
	if (ESCAPE_TRIGGER_RE.test(value)) {
		return `"${value.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`;
	}
	return value;
}

function fieldTerm(field: string, value: string): string {
	return `${field.replace(FIELD_SPECIAL_RE, '\\$&')}:${escapeFilterValue(value)}`;
}

/** Composes free text + filters into a runnable Quickwit query; empty input yields `*` (match-all). */
export function composeQuery(text: string, filters: Filter[]): string {
	const trimmed = text.trim();
	const hasText = trimmed !== '' && trimmed !== '*';
	if (filters.length === 0) return hasText ? text : '*';

	const byField = new Map<string, { includes: string[]; excludes: string[] }>();
	for (const f of filters) {
		let entry = byField.get(f.field);
		if (!entry) {
			entry = { includes: [], excludes: [] };
			byField.set(f.field, entry);
		}
		if (f.exclude) entry.excludes.push(f.value);
		else entry.includes.push(f.value);
	}

	const clauses: string[] = [];
	for (const [field, { includes, excludes }] of byField) {
		if (includes.length === 1) {
			clauses.push(fieldTerm(field, includes[0]));
		} else if (includes.length > 1) {
			const or = includes.map((v) => fieldTerm(field, v)).join(' OR ');
			clauses.push(`(${or})`);
		}
		for (const v of excludes) {
			clauses.push(`NOT ${fieldTerm(field, v)}`);
		}
	}

	const joined = clauses.join(' AND ');
	return hasText ? `(${text}) AND ${joined}` : joined;
}
