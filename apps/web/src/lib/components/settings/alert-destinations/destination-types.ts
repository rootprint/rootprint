import type { DestinationType } from 'api/schemas';

export const DESTINATION_TYPE_LABELS: Record<DestinationType, string> = {
	slack: 'Slack',
	webhook: 'Webhook'
};
