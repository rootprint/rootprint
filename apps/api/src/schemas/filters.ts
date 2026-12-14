import * as v from 'valibot';

import { FILTER_FIELD_PATTERN } from '../lib/quickwit/query.js';
import type { Filter } from '../types.js';

export const fieldName = v.pipe(
	v.string(),
	v.regex(
		/^[@$_\-a-zA-Z][@$_/.\-a-zA-Z0-9]{0,254}$/,
		'Field name must start with a letter, "@", "$", "_" or "-", then contain only letters, digits, or . - _ / @ $ (max 255 characters).'
	)
);

export const FilterSchema: v.GenericSchema<Filter> = v.object({
	field: v.pipe(v.string(), v.regex(FILTER_FIELD_PATTERN, 'Invalid filter field name.')),
	value: v.pipe(v.string(), v.minLength(1)),
	exclude: v.boolean()
});

export const SortDirectionSchema = v.picklist(['asc', 'desc']);
