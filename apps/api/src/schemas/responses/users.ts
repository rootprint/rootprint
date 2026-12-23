import * as v from 'valibot';

import { named } from '../../lib/openapi/describe.js';
import { isoTimestampString } from '../../utils/valibot.js';
import { userRoles } from '../users.js';

const userRoleSchema = v.nullable(v.picklist(userRoles));
const userStatusSchema = v.picklist(['active', 'pending', 'expired']);

// Mirrors listUsers() in user.service.ts; sensitive fields are excluded.
export const UserResponse = named(
	'UserResponse',
	v.object({
		id: v.string(),
		name: v.string(),
		email: v.string(),
		role: userRoleSchema,
		lastActive: v.nullable(isoTimestampString),
		createdAt: isoTimestampString,
		status: userStatusSchema,
		inviteUrl: v.nullable(v.string()),
		inviteExpiresAt: v.nullable(isoTimestampString)
	})
);

export const UserListResponse = v.array(UserResponse);

export const InviteUrlResponse = named('InviteUrlResponse', v.object({ inviteUrl: v.string() }));

export type User = v.InferOutput<typeof UserResponse>;
