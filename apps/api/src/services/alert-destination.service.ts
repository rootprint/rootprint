import { desc, eq } from 'drizzle-orm';

import { config } from '../config.js';
import { alertDestination } from '../db/schema.js';
import type { Db } from '../lib/db.js';
import type {
	CreateAlertDestinationInput,
	UpdateAlertDestinationInput
} from '../schemas/alert-destinations.js';
import type { AlertDestination } from '../schemas/responses/alert-destinations.js';
import { badRequest, internal, notFound, withUniqueViolation } from '../utils/http-error.js';
import { sendToDestination } from './alert-send.service.js';

type DestinationRow = typeof alertDestination.$inferSelect;

const NAME_TAKEN_CODE = 'DESTINATION_NAME_TAKEN';
const NAME_TAKEN_MSG = 'A destination with this name already exists';

function toPublic(row: DestinationRow): AlertDestination {
	return {
		id: row.id,
		name: row.name,
		type: row.type,
		host: new URL(row.url).host,
		createdAt: row.createdAt.toISOString(),
		updatedAt: row.updatedAt.toISOString()
	};
}

export async function listDestinations(db: Db): Promise<AlertDestination[]> {
	const rows = await db.select().from(alertDestination).orderBy(desc(alertDestination.id));
	return rows.map(toPublic);
}

export async function createDestination(
	db: Db,
	input: CreateAlertDestinationInput
): Promise<AlertDestination> {
	const [row] = await withUniqueViolation(NAME_TAKEN_MSG, NAME_TAKEN_CODE, () =>
		db.insert(alertDestination).values(input).returning()
	);
	if (!row) throw internal('Failed to create destination');
	return toPublic(row);
}

export async function updateDestination(
	db: Db,
	id: number,
	patch: UpdateAlertDestinationInput
): Promise<AlertDestination> {
	const [row] = await withUniqueViolation(NAME_TAKEN_MSG, NAME_TAKEN_CODE, () =>
		db.update(alertDestination).set(patch).where(eq(alertDestination.id, id)).returning()
	);
	if (!row) throw notFound('Destination not found');
	return toPublic(row);
}

export async function deleteDestination(db: Db, id: number): Promise<void> {
	const [row] = await db
		.delete(alertDestination)
		.where(eq(alertDestination.id, id))
		.returning({ id: alertDestination.id });
	if (!row) throw notFound('Destination not found');
}

export async function sendTestMessage(db: Db, id: number): Promise<void> {
	const [row] = await db.select().from(alertDestination).where(eq(alertDestination.id, id));
	if (!row) throw notFound('Destination not found');
	const result = await sendToDestination(row, {
		id: crypto.randomUUID(),
		event: 'test',
		createdAt: new Date().toISOString(),
		text: `Test message from Rootprint. Alerts sent to "${row.name}" will arrive here.`,
		url: config.frontendUrl ?? config.origin
	});
	if (!result.ok) throw badRequest(result.reason, 'DESTINATION_TEST_FAILED');
}
