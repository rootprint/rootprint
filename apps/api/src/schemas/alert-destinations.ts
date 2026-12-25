import * as v from 'valibot';

import { boundedName } from './names.js';
import { isHttpsOrPrivate } from './settings.js';

export const DESTINATION_TYPES = ['slack', 'webhook'] as const;
export type DestinationType = (typeof DESTINATION_TYPES)[number];

function hasNoCredentials(raw: string): boolean {
	try {
		const url = new URL(raw);
		return !url.username && !url.password;
	} catch {
		return true; // `v.url` already reports an invalid URL
	}
}

const destinationUrl = v.pipe(
	v.string(),
	v.trim(),
	v.url('Enter a valid URL'),
	v.check(isHttpsOrPrivate, 'URL must use https, or http on a private network'),
	// Bun's fetch drops them without an error, so the receiver would see an unauthenticated request.
	v.check(hasNoCredentials, 'URL must not contain a username or password')
);

export const createAlertDestinationSchema = v.object({
	name: boundedName('Name', 128),
	type: v.picklist(DESTINATION_TYPES),
	url: destinationUrl
});
export type CreateAlertDestinationInput = v.InferOutput<typeof createAlertDestinationSchema>;

export const updateAlertDestinationSchema = v.pipe(
	v.partial(v.omit(createAlertDestinationSchema, ['type'])),
	v.check((b) => Object.keys(b).length > 0, 'at least one field is required')
);
export type UpdateAlertDestinationInput = v.InferOutput<typeof updateAlertDestinationSchema>;
