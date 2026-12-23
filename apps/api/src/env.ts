import type { VerifiedApiKey } from './services/api-key.service.js';

type RequestSession = { user: { id: string; role?: string | null } };

export type AppEnv = {
	Variables: {
		requestId: string;
		session?: RequestSession;
		apiKey?: VerifiedApiKey;
		apiKeyActor?: { keyId: string };
		/** Extra attributes for this request's log line; written through `addLogAttrs`. */
		logAttrs?: Record<string, unknown>;
	};
};

export type AuthedEnv = {
	Variables: AppEnv['Variables'] & { session: RequestSession };
};

export type KeyedEnv = {
	Variables: AppEnv['Variables'] & { apiKey: VerifiedApiKey };
};
