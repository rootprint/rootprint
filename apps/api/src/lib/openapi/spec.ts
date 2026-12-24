import { generateSpecs } from 'hono-openapi';
import type { GenerateSpecOptions } from 'hono-openapi';
import type { Env, Hono } from 'hono';
import type { Schema } from 'hono/types';

import { authOpenAPISchema } from '../auth.js';
import { decorateAuthPaths } from './auth-descriptions.js';
import { errorResponseComponents } from './errors.js';
import { APP_VERSION } from '../../utils/version.js';

const documentation: GenerateSpecOptions['documentation'] = {
	openapi: '3.1.0',
	info: {
		title: 'Rootprint API',
		version: APP_VERSION,
		description: 'HTTP API for the Rootprint log management platform.'
	},
	servers: [{ url: 'https://example.com', description: 'Rootprint API' }],
	components: {
		securitySchemes: {
			cookieAuth: { type: 'apiKey', in: 'cookie', name: 'better-auth.session_token' },
			ingestBearer: { type: 'http', scheme: 'bearer', description: 'Ingest API key' },
			personalBearer: {
				type: 'http',
				scheme: 'bearer',
				description: 'Query API key (personal or service account)'
			}
		},
		responses: errorResponseComponents
	},
	security: [{ cookieAuth: [] }]
};

// Single source of truth so the live /api/openapi.json and the generated file match.
const specOptions = {
	documentation,
	excludeStaticFile: true,
	excludeMethods: ['OPTIONS', 'HEAD'],
	// Keep only the documented API surface; drop the SPA catch-all and asset routes.
	exclude: [/^\/(?!api\/|v1\/).*/]
} satisfies Partial<GenerateSpecOptions>;

type PathItemObject = Record<string, unknown>;

function prefixedAuthPaths(paths: Record<string, PathItemObject>): Record<string, PathItemObject> {
	return Object.fromEntries(Object.entries(paths).map(([p, item]) => [`/api/auth${p}`, item]));
}

type ParameterObject = { schema?: { type?: unknown; default?: unknown } };

// Integer query params validate as digit strings, so their defaults come through as the raw
// pre-transform string; publish them as numbers to match the schema's output type.
function numericParamDefaults(paths: Record<string, PathItemObject>): void {
	for (const item of Object.values(paths)) {
		for (const op of Object.values(item)) {
			const params = (op as { parameters?: ParameterObject[] } | undefined)?.parameters ?? [];
			for (const { schema } of params) {
				if (schema?.type === 'integer' && typeof schema.default === 'string') {
					schema.default = Number(schema.default);
				}
			}
		}
	}
}

export async function buildSpec<E extends Env, S extends Schema, P extends string>(
	app: Hono<E, S, P>
) {
	const [spec, authSpec] = await Promise.all([
		generateSpecs(app, specOptions),
		authOpenAPISchema()
	]);
	const authPaths = decorateAuthPaths(
		prefixedAuthPaths(authSpec.paths as Record<string, PathItemObject>)
	);
	numericParamDefaults(spec.paths as Record<string, PathItemObject>);

	return {
		...spec,
		paths: { ...spec.paths, ...authPaths },
		components: {
			...spec.components,
			securitySchemes: {
				...spec.components?.securitySchemes,
				...authSpec.components?.securitySchemes
			},
			schemas: {
				...spec.components?.schemas,
				...authSpec.components?.schemas
			}
		}
	};
}
