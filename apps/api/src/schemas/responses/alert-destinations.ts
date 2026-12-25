import * as v from 'valibot';

import { named } from '../../lib/openapi/describe.js';
import { isoTimestampString } from '../../utils/valibot.js';
import { DESTINATION_TYPES } from '../alert-destinations.js';

/** `host` stands in for the URL, which is a secret and never leaves the server. */
export const AlertDestinationResponse = named(
	'AlertDestinationResponse',
	v.object({
		id: v.number(),
		name: v.string(),
		type: v.picklist(DESTINATION_TYPES),
		host: v.string(),
		createdAt: isoTimestampString,
		updatedAt: isoTimestampString
	})
);

export const AlertDestinationListResponse = v.array(AlertDestinationResponse);

export type AlertDestination = v.InferOutput<typeof AlertDestinationResponse>;
