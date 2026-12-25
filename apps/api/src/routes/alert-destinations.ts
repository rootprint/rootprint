import { Hono } from 'hono';

import type { AuthedEnv } from '../env.js';
import { db } from '../lib/db.js';
import { describe, validator } from '../lib/openapi/describe.js';
import { requireAdmin } from '../middleware/require-admin.js';
import {
	createAlertDestinationSchema,
	updateAlertDestinationSchema
} from '../schemas/alert-destinations.js';
import {
	AlertDestinationListResponse,
	AlertDestinationResponse
} from '../schemas/responses/alert-destinations.js';
import {
	createDestination,
	deleteDestination,
	listDestinations,
	sendTestMessage,
	updateDestination
} from '../services/alert-destination.service.js';
import { DestinationIdParams } from '../utils/params.js';

// Routes are chained so Hono propagates request/response types for the RPC client.
export const alertDestinationsRouter = new Hono<AuthedEnv>()
	.use('*', requireAdmin)
	.get(
		'/',
		describe({
			tag: 'Alert destinations',
			summary: 'List alert destinations',
			ok: AlertDestinationListResponse
		}),
		async (c) => c.json(await listDestinations(db))
	)
	.post(
		'/',
		describe({
			tag: 'Alert destinations',
			summary: 'Create alert destination',
			ok: AlertDestinationResponse,
			okStatus: 201,
			okDescription: 'Alert destination created',
			errors: [409]
		}),
		validator('json', createAlertDestinationSchema),
		async (c) => c.json(await createDestination(db, c.req.valid('json')), 201)
	)
	.patch(
		'/:destinationId',
		describe({
			tag: 'Alert destinations',
			summary: 'Update alert destination',
			ok: AlertDestinationResponse,
			errors: [409]
		}),
		validator('param', DestinationIdParams),
		validator('json', updateAlertDestinationSchema),
		async (c) => {
			const { destinationId } = c.req.valid('param');
			return c.json(await updateDestination(db, destinationId, c.req.valid('json')));
		}
	)
	.delete(
		'/:destinationId',
		describe({
			tag: 'Alert destinations',
			summary: 'Delete alert destination',
			okStatus: 204,
			okDescription: 'Alert destination deleted'
		}),
		validator('param', DestinationIdParams),
		async (c) => {
			await deleteDestination(db, c.req.valid('param').destinationId);
			return c.body(null, 204);
		}
	)
	.post(
		'/:destinationId/test',
		describe({
			tag: 'Alert destinations',
			summary: 'Send test message',
			description:
				'Makes one delivery attempt. A failed delivery answers 400 `DESTINATION_TEST_FAILED` with the reason.',
			okStatus: 204,
			okDescription: 'Test message delivered'
		}),
		validator('param', DestinationIdParams),
		async (c) => {
			await sendTestMessage(db, c.req.valid('param').destinationId);
			return c.body(null, 204);
		}
	);
