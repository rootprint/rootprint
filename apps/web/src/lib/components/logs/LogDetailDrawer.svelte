<script lang="ts">
	import { untrack } from 'svelte';
	import { ExternalLink, GripVertical, RotateCw } from 'lucide-svelte';
	import { toast } from 'svelte-sonner';

	import { page } from '$app/state';

	import DrawerHeader, { type DrawerTab } from './drawer/DrawerHeader.svelte';
	import ContextPane from './drawer/ContextPane.svelte';
	import {
		availableScopes,
		resolveScope,
		scopeFields,
		type ContextScope
	} from '#lib/components/logs/context-scope.js';
	import JsonPane from './drawer/JsonPane.svelte';
	import ParametersPane from './drawer/ParametersPane.svelte';
	import TracebackPane from './drawer/TracebackPane.svelte';
	import SpanDetailPane from '#lib/components/traces/SpanDetailPane.svelte';
	import CopyButton from '#lib/components/ui/CopyButton.svelte';
	import TracePane from '#lib/components/traces/TracePane.svelte';
	import { buildTraceModel } from '#lib/components/traces/trace-model.js';
	import { fetchTrace } from '#lib/api/traces.js';
	import { createShare } from '#lib/api/shares.js';
	import { ApiError } from '#lib/api/errors.js';
	import { getByPath } from '#lib/components/logs/get-by-path.js';
	import { readString, removeKey, writeString } from '#lib/utils/safe-storage.js';
	import { traceDetailHref } from '#lib/utils/trace-params.js';
	import { isTraceId } from 'api/schemas';
	import type { LogHit, TraceModel } from '#lib/types.js';
	import type { SearchStore } from '#lib/components/logs/search.svelte.js';

	const MAX_SHARE_PAYLOAD_BYTES = 64 * 1024;

	const DRAWER_WIDTH_KEY = 'rootprint:drawer-width';

	// Mounted once per open, so everything below starts fresh with each opened log.
	let {
		hit,
		onClose,
		onReplaceHit,
		store
	}: {
		hit: LogHit;
		onClose: () => void;
		onReplaceHit: (hit: LogHit) => void;
		store: SearchStore;
	} = $props();

	let activeTab = $state<DrawerTab>('parameters');
	// Owned here because a Context row click switches tabs, which unmounts ContextPane.
	let contextScope = $state<ContextScope>('service');
	let contextCustomFields = $state<string[]>([]);
	const contextFields = $derived(store.fieldConfig ? scopeFields(hit.raw, store.fieldConfig) : []);

	// Runs on every anchor change, on any tab, so a dropped preset never comes back. Pre, so
	// ContextPane's loader sees the result.
	$effect.pre(() => {
		const fields = contextFields;
		untrack(() => {
			contextScope = resolveScope(contextScope, availableScopes(fields));
			const kept = contextCustomFields.filter((f) => fields.some((p) => p.field === f));
			if (kept.length !== contextCustomFields.length) contextCustomFields = kept;
		});
	});

	// Logs left through a Context row click, for Back.
	let contextTrail = $state.raw<LogHit[]>([]);

	function goTo(next: LogHit, tab: DrawerTab): void {
		onReplaceHit(next);
		activeTab = tab;
		queueMicrotask(() => dialogRef?.focus());
	}

	function back(): void {
		const previous = contextTrail.at(-1);
		if (!previous) return;
		contextTrail = contextTrail.slice(0, -1);
		goTo(previous, 'context');
	}

	const traceback = $derived.by((): unknown => {
		const path = store.fieldConfig?.tracebackField;
		if (!path) return undefined;
		return getByPath(hit.raw, path);
	});
	const hasTraceback = $derived(traceback != null && traceback !== '');
	const traceId = $derived.by((): string | null => {
		const path = store.fieldConfig?.traceIdField;
		if (!path) return null;
		const v = getByPath(hit.raw, path);
		const id = typeof v === 'string' ? v.toLowerCase() : v;
		return isTraceId(id) ? id : null;
	});
	let selectedSpanId = $state<string | null>(null);
	let traceLoad = $state.raw<{ traceId: string; model: Promise<TraceModel> } | null>(null);

	function loadTrace(id: string): void {
		const model = fetchTrace(id).then(buildTraceModel);
		// A superseded load is no longer awaited, so its rejection would go unhandled.
		model.catch(() => {});
		traceLoad = { traceId: id, model };
	}

	// Only once the tab opens: each fetch is a span search plus an audit row.
	$effect(() => {
		if (activeTab === 'trace' && traceId !== null && traceLoad?.traceId !== traceId) {
			loadTrace(traceId);
		}
	});

	let dialogRef: HTMLDivElement | null = $state(null);
	const previousFocus = document.activeElement as HTMLElement | null;

	// Null until the user drags; the style clamps whatever is stored to the window.
	let widthPx = $state<number | null>(Number(readString(DRAWER_WIDTH_KEY)) || null);
	let dragging = $state(false);
	let dragStartX = 0;
	let dragStartWidth = 0;

	// Body decoration follows `dragging` reactively so it can't leak if pointerup/
	// pointercancel is missed (devtools, alt-tab, drag-outside-window).
	$effect(() => {
		if (!dragging) return;
		document.body.classList.add('select-none', 'cursor-ew-resize');
		return () => {
			document.body.classList.remove('select-none', 'cursor-ew-resize');
		};
	});

	$effect(() => {
		document.body.classList.add('overflow-hidden');
		return () => document.body.classList.remove('overflow-hidden');
	});

	$effect(() => {
		if (activeTab === 'trace' && traceId === null) activeTab = 'parameters';
		else if (activeTab === 'traceback' && !hasTraceback) activeTab = 'parameters';
	});

	function close() {
		onClose();
		queueMicrotask(() => previousFocus?.focus());
	}

	function closeSpan(): void {
		const closed = selectedSpanId;
		selectedSpanId = null;
		if (closed) queueMicrotask(() => document.getElementById(`span-btn-${closed}`)?.focus());
	}

	const focusOnCreate = (node: HTMLElement) => node.focus();

	function handleKeydown(e: KeyboardEvent) {
		if (e.key !== 'Escape') return;
		e.preventDefault();
		if (selectedSpanId !== null) closeSpan();
		else close();
	}

	async function shareLog(): Promise<string | undefined> {
		const indexId = store.selectedIndex;
		const startTime = store.resolvedStartTs;
		const endTime = store.resolvedEndTs;
		if (indexId === null || startTime === undefined || endTime === undefined) {
			toast.error('Search context not ready');
			return;
		}
		const sharePayload = {
			indexId,
			query: store.query,
			startTime,
			endTime,
			hit: hit.raw,
			filters: store.filters
		};
		const payloadSize = new TextEncoder().encode(JSON.stringify(sharePayload)).byteLength;
		if (payloadSize > MAX_SHARE_PAYLOAD_BYTES) {
			toast.error('Share payload too large');
			return;
		}
		try {
			const { code } = await createShare(sharePayload);
			return `${window.location.origin}/s/${code}`;
		} catch (e) {
			toast.error(e instanceof ApiError ? e.message : 'Failed to create share');
		}
	}

	function handleHandlePointerDown(e: PointerEvent): void {
		if (!dialogRef) return;
		const target = e.currentTarget as HTMLElement;
		target.setPointerCapture(e.pointerId);
		dragging = true;
		dragStartX = e.clientX;
		dragStartWidth = dialogRef.offsetWidth;
	}

	function handleHandlePointerMove(e: PointerEvent): void {
		if (!dragging) return;
		widthPx = dragStartWidth + dragStartX - e.clientX; // moving left widens the right-anchored drawer
	}

	function handleHandlePointerUp(): void {
		if (!dragging) return;
		dragging = false;
		if (dialogRef) writeString(DRAWER_WIDTH_KEY, String(dialogRef.offsetWidth));
	}

	function resetWidth(): void {
		removeKey(DRAWER_WIDTH_KEY);
		widthPx = null;
	}
</script>

<svelte:window onkeydown={handleKeydown} />

{#snippet traceSummary()}
	{#if traceId}
		{@const id = traceId}
		<CopyButton
			text={id}
			class="border-line bg-base-200/60 text-muted hover:bg-base-300 hover:text-base-content inline-flex h-7 items-center gap-1.5 rounded border px-2 text-xs transition-colors"
			aria-label="Copy trace ID"
			title={`Copy trace ID: ${id}`}
		>
			Trace ID
		</CopyButton>
		<a
			href={traceDetailHref(id, { index: store.selectedIndex, returnTo: page.url })}
			class="btn btn-ghost btn-xs ml-auto"
		>
			<ExternalLink class="size-3" aria-hidden="true" />
			Open trace page
		</a>
	{/if}
{/snippet}

<button
	type="button"
	class="bg-base-content/40 fixed inset-0 z-40"
	aria-label="Close detail"
	onclick={close}
></button>

<div
	bind:this={dialogRef}
	tabindex={-1}
	class="border-line bg-base-100 fixed top-0 right-0 z-50 flex h-full max-w-full flex-col border-l shadow-lg outline-none"
	style="width: clamp(400px, {widthPx === null ? '50vw' : `${widthPx}px`}, 90vw)"
	role="dialog"
	aria-modal="true"
	aria-labelledby="log-detail-title"
	{@attach focusOnCreate}
>
	<!-- Mouse-only affordance with no keyboard equivalent, so aria-hidden + tabindex="-1" is deliberate. -->
	<button
		type="button"
		tabindex="-1"
		aria-hidden="true"
		title="Drag to resize · double-click to reset"
		class={[
			'border-line bg-base-100 text-muted hover:bg-base-200 hover:text-base-content rounded-box absolute top-1/2 left-0 -ml-2 flex h-8 w-4 -translate-x-full -translate-y-1/2 cursor-ew-resize items-center justify-center border transition-colors',
			dragging && 'bg-base-200 text-base-content'
		]}
		onpointerdown={handleHandlePointerDown}
		onpointermove={handleHandlePointerMove}
		onpointerup={handleHandlePointerUp}
		onpointercancel={handleHandlePointerUp}
		ondblclick={resetWidth}
	>
		<GripVertical class="size-3" aria-hidden="true" />
	</button>

	<DrawerHeader
		{hit}
		{activeTab}
		{hasTraceback}
		hasTrace={traceId !== null}
		meta={traceSummary}
		onTabChange={(t) => {
			activeTab = t;
			selectedSpanId = null;
		}}
		onShare={shareLog}
		onBack={contextTrail.length > 0 ? back : undefined}
		onClose={close}
	/>

	<div
		class="min-h-0 flex-1"
		role="tabpanel"
		id={`drawer-panel-${activeTab}`}
		aria-labelledby={`drawer-tab-${activeTab}`}
	>
		{#if activeTab === 'parameters'}
			<ParametersPane {hit} {store} />
		{:else if activeTab === 'traceback'}
			<TracebackPane value={traceback} />
		{:else if activeTab === 'trace'}
			{#await traceLoad?.model}
				<div role="status" class="flex h-full items-center justify-center">
					<span class="loading loading-spinner loading-sm"></span>
					<span class="sr-only">Loading trace</span>
				</div>
			{:then model}
				{#if model}
					{@const span = selectedSpanId ? model.byId.get(selectedSpanId) : undefined}
					<TracePane
						{model}
						{selectedSpanId}
						onSelectSpan={(id) => (selectedSpanId = id)}
						onReload={() => traceId && loadTrace(traceId)}
					/>
					{#if span}
						<!-- Positioned against the fixed dialog; the strip left uncovered keeps the drawer in view. -->
						<div
							tabindex="-1"
							class="border-line bg-base-100 absolute inset-y-0 right-0 z-10 w-[88%] border-l shadow-lg outline-none"
							aria-label="Span detail"
							role="region"
							{@attach focusOnCreate}
						>
							<SpanDetailPane
								{span}
								resources={model.resources}
								traceStartMicros={model.traceStartMicros}
								onSelectSpan={(id) => (selectedSpanId = id)}
								onClose={closeSpan}
								logsHref={null}
							/>
						</div>
					{/if}
				{/if}
			{:catch e}
				<div
					role="alert"
					class="flex h-full flex-col items-center justify-center gap-3 px-6 text-center"
				>
					<p class="text-warning-ink text-sm">
						{e instanceof Error ? e.message : 'Failed to load trace'}
					</p>
					<button
						type="button"
						class="btn btn-sm btn-ghost gap-1.5"
						onclick={() => traceId && loadTrace(traceId)}
					>
						<RotateCw class="size-3.5" aria-hidden="true" />
						Try again
					</button>
				</div>
			{/await}
		{:else if activeTab === 'context'}
			<ContextPane
				{hit}
				{store}
				fields={contextFields}
				bind:scope={contextScope}
				bind:customFields={contextCustomFields}
				onCloseDrawer={close}
				onReplaceHit={(h) => {
					if (h !== hit) contextTrail = [...contextTrail, hit];
					goTo(h, 'parameters');
				}}
			/>
		{:else}
			<JsonPane raw={hit.raw} />
		{/if}
	</div>
</div>
