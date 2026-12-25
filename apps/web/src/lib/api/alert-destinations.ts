import type { InferResponseType } from 'hono/client';

import { client } from '#lib/api/client.js';
import { readApiError } from '#lib/api/errors.js';
import type { CreateAlertDestinationInput, UpdateAlertDestinationInput } from 'api/schemas';

const destinations = client.api['alert-destinations'];

export type AlertDestinationView = InferResponseType<typeof destinations.$get, 200>[number];

export async function listDestinations(): Promise<AlertDestinationView[]> {
	const res = await destinations.$get();
	if (!res.ok) throw await readApiError(res, 'Failed to load alert destinations');
	return res.json();
}

export async function createDestination(input: CreateAlertDestinationInput): Promise<void> {
	const res = await destinations.$post({ json: input });
	if (!res.ok) throw await readApiError(res, 'Failed to add destination');
}

export async function updateDestination(
	id: number,
	patch: UpdateAlertDestinationInput
): Promise<void> {
	const res = await destinations[':destinationId'].$patch({
		param: { destinationId: String(id) },
		json: patch
	});
	if (!res.ok) throw await readApiError(res, 'Failed to save destination');
}

export async function deleteDestination(id: number): Promise<void> {
	const res = await destinations[':destinationId'].$delete({
		param: { destinationId: String(id) }
	});
	if (!res.ok) throw await readApiError(res, 'Failed to delete destination');
}

export async function testDestination(id: number): Promise<void> {
	const res = await destinations[':destinationId'].test.$post({
		param: { destinationId: String(id) }
	});
	if (!res.ok) throw await readApiError(res, 'Failed to send test message');
}
