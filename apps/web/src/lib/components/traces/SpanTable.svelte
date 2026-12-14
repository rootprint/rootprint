<script lang="ts">
	import { EXPLORE_PAGE_SIZE, MAX_EXPLORE_OFFSET, type ExploreSort } from 'api/constants';

	import { goto } from '$app/navigation';
	import { page } from '$app/state';

	import {
		fetchExploreSpans,
		queryErrorOf,
		type ExploreFilters,
		type ExploreSpanRow
	} from '#lib/api/traces.js';
	import { rowActivate } from '#lib/attachments/row-activate.js';
	import CopyButton from '#lib/components/ui/CopyButton.svelte';
	import EmptyPanel from '#lib/components/ui/EmptyPanel.svelte';
	import PanelError from '#lib/components/ui/PanelError.svelte';
	import SortButton from '#lib/components/ui/SortButton.svelte';
	import { SpanPages } from '#lib/stores/span-pages.svelte.js';
	import { formatDurationMicros } from '#lib/utils/format.js';
	import { readLastIndex } from '#lib/utils/last-index.js';
	import { serviceColor } from '#lib/utils/service-color.js';
	import { formatTimestamp } from '#lib/utils/time.js';
	import { traceDetailHref } from '#lib/utils/trace-params.js';

	type SortField = 'start' | 'duration';

	type Props = {
		filters: ExploreFilters;
		sort: ExploreSort;
		onSort: (sort: ExploreSort) => void;
	};

	let { filters, sort, onSort }: Props = $props();

	const logIndex = readLastIndex();
	const pages = new SpanPages({
		pageSize: EXPLORE_PAGE_SIZE,
		maxOffset: MAX_EXPLORE_OFFSET,
		fetchPage: (pagination) => fetchExploreSpans({ ...filters, sort, ...pagination })
	});
	const queryFailure = $derived(queryErrorOf(pages.failure) !== null);

	function hrefFor(row: ExploreSpanRow): string {
		return traceDetailHref(row.traceId, { index: logIndex, span: row.spanId, returnTo: page.url });
	}

	function toggleSort(field: SortField) {
		onSort(sort === `-${field}` ? field : `-${field}`);
	}

	function ariaSort(field: SortField): 'ascending' | 'descending' | 'none' {
		if (sort === `-${field}`) return 'descending';
		if (sort === field) return 'ascending';
		return 'none';
	}
</script>

<section class="flex flex-col gap-2" aria-label="Traces">
	{#if pages.loading && pages.rows.length === 0}
		<div class="skeleton h-64 w-full" role="status" aria-label="Loading spans"></div>
	{:else if pages.failure !== null && pages.rows.length === 0 && !queryFailure}
		<PanelError message="Couldn't load spans" error={pages.failure} retry={pages.loadPage} />
	{:else if pages.rows.length === 0}
		<EmptyPanel title="No spans match these filters">
			Try a wider time range or fewer filters.
		</EmptyPanel>
	{:else}
		<div
			class={[
				'border-line rounded-box overflow-x-auto border',
				!pages.hasLoadedPage && 'opacity-60'
			]}
		>
			<table class="table-xs table min-w-[760px] text-xs">
				<thead>
					<tr class="bg-base-200/70 text-muted font-medium">
						<th scope="col" aria-sort={ariaSort('start')}>
							<SortButton
								label="Time"
								direction={ariaSort('start')}
								onclick={() => toggleSort('start')}
							/>
						</th>
						<th scope="col">Service</th>
						<th scope="col">Operation</th>
						<th scope="col" class="text-right" aria-sort={ariaSort('duration')}>
							<SortButton
								label="Duration"
								direction={ariaSort('duration')}
								onclick={() => toggleSort('duration')}
							/>
						</th>
						<th scope="col">Status</th>
						<th scope="col">Trace ID</th>
					</tr>
				</thead>
				<tbody>
					{#each pages.rows as row (row.traceId + row.spanId)}
						<tr
							class="border-line hover:bg-base-200/60 cursor-pointer border-b last:border-b-0"
							{@attach rowActivate(() => () => void goto(hrefFor(row)))}
						>
							<td class="text-muted font-mono whitespace-nowrap tabular-nums">
								{formatTimestamp(row.startMs)}
							</td>
							<td>
								<span class="inline-flex items-center gap-1 font-mono">
									<span
										class="status"
										style="background-color: {serviceColor(row.service)}"
										aria-hidden="true"
									></span>
									{row.service}
								</span>
							</td>
							<td class="max-w-sm font-mono">
								<a href={hrefFor(row)} class="block truncate hover:underline" title={row.operation}>
									{row.operation}
								</a>
							</td>
							<td class="text-right whitespace-nowrap tabular-nums">
								{formatDurationMicros(row.durationMicros)}
							</td>
							<td class="whitespace-nowrap">
								{#if row.isError}
									<span class="badge badge-error badge-xs">Error</span>
								{:else}
									<span class="text-subtle">OK</span>
								{/if}
								{#if row.httpStatus !== null}
									<span class={['ml-1 tabular-nums', row.httpStatus >= 500 && 'text-error']}>
										{row.httpStatus}
									</span>
								{/if}
							</td>
							<td>
								<CopyButton
									text={row.traceId}
									class="btn btn-ghost btn-xs -mx-2 font-mono font-normal"
									aria-label={`Copy trace ID ${row.traceId}`}
								>
									{row.traceId.slice(0, 12)}
								</CopyButton>
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		{#if pages.failure !== null && !queryFailure}
			<PanelError
				message={pages.hasLoadedPage ? "Couldn't load more spans" : "Couldn't load spans"}
				error={pages.failure}
				retry={pages.loadPage}
			/>
		{:else if !pages.atEnd && !queryFailure}
			<button
				type="button"
				class="btn btn-ghost btn-sm self-center"
				disabled={pages.loading}
				onclick={pages.loadPage}
			>
				{pages.loading && pages.hasLoadedPage ? 'Loading…' : 'Load more'}
			</button>
		{/if}
	{/if}
</section>
