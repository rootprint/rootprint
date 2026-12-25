import { client } from '#lib/api/client.js';
import { readApiError } from '#lib/api/errors.js';
import type { ExportFormat } from 'api/types';

export type ExportSearch = {
	indexId: string;
	query: string;
	startTs: number;
	endTs: number;
};

export async function fetchExport(
	input: ExportSearch & { format: ExportFormat },
	signal: AbortSignal
): Promise<{ blob: Blob; filename: string }> {
	const res = await client.api.indexes[':indexId'].logs.export.$get(
		{
			param: { indexId: input.indexId },
			query: {
				q: input.query,
				startTs: String(input.startTs),
				endTs: String(input.endTs),
				format: input.format
			}
		},
		{ init: { signal } }
	);
	if (!res.ok) throw await readApiError(res, 'Export failed');
	const filename = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1];
	return { blob: await res.blob(), filename: filename ?? 'rootprint-export' };
}
