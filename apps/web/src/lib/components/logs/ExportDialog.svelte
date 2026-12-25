<script lang="ts">
	import { Download, Info } from 'lucide-svelte';
	import { toast } from 'svelte-sonner';

	import { fetchExport, type ExportSearch } from '#lib/api/exports.js';
	import { isAbortError } from '#lib/api/errors.js';
	import Modal from '#lib/components/ui/Modal.svelte';
	import { EXPORT_MAX_ROWS } from 'api/constants';
	import type { ExportFormat } from 'api/types';

	type Props = {
		/** Taken when the dialog opens, so an auto-refresh behind it can't change what gets exported. */
		search: ExportSearch;
		numHits: number | null;
		format: ExportFormat;
		onClose: () => void;
	};

	let { search, numHits, format = $bindable(), onClose }: Props = $props();

	let open = $state(true);
	let exporting = $state(false);
	let formError = $state<string | null>(null);
	const abort = new AbortController();
	$effect(() => () => abort.abort());

	const FORMATS: { value: ExportFormat; label: string }[] = [
		{ value: 'json', label: 'JSON' },
		{ value: 'csv', label: 'CSV' },
		{ value: 'text', label: 'Text' }
	];

	const exportLabel = $derived.by(() => {
		const label = FORMATS.find((f) => f.value === format)?.label;
		if (numHits === null) return `Export as ${label}`;
		return `Export ${Math.min(numHits, EXPORT_MAX_ROWS).toLocaleString()} logs as ${label}`;
	});

	async function startExport() {
		exporting = true;
		formError = null;
		try {
			const { blob, filename } = await fetchExport({ ...search, format }, abort.signal);
			const a = document.createElement('a');
			a.href = URL.createObjectURL(blob);
			a.download = filename;
			a.click();
			setTimeout(() => URL.revokeObjectURL(a.href), 60_000);

			toast.success('Export ready. Check your downloads');
			open = false;
		} catch (e) {
			if (isAbortError(e)) return;
			formError = e instanceof Error ? e.message : 'Export failed';
		} finally {
			exporting = false;
		}
	}
</script>

<Modal bind:open title="Export Logs" onclose={onClose}>
	<div class="flex flex-col gap-3">
		<div>
			<div class="text-muted mb-1 text-xs">Format</div>
			<div class="join w-full">
				{#each FORMATS as opt (opt.value)}
					<button
						type="button"
						class="btn btn-ghost join-item btn-xs flex-1 {format === opt.value ? 'btn-active' : ''}"
						onclick={() => (format = opt.value)}
					>
						{opt.label}
					</button>
				{/each}
			</div>
			{#if format === 'text'}
				<p class="text-muted mt-1 text-xs">
					Timestamp, level and message only. Choose JSON or CSV to export every field.
				</p>
			{/if}
		</div>

		{#if numHits !== null}
			<p class="text-muted text-sm">
				{numHits.toLocaleString()} logs match your search
			</p>
		{/if}

		{#if numHits !== null && numHits > EXPORT_MAX_ROWS}
			<div
				class="border-warning/60 bg-base-200/60 text-base-content flex items-center gap-2 rounded-r border-l-2 px-3 py-2 text-xs"
			>
				<Info class="text-warning-ink size-3.5 shrink-0" aria-hidden="true" />
				Only the first {EXPORT_MAX_ROWS.toLocaleString()} logs will be exported
			</div>
		{/if}

		{#if formError}
			<div role="alert" class="alert alert-error py-2 text-xs">{formError}</div>
		{/if}

		<button
			type="button"
			class="btn btn-primary btn-sm w-full"
			disabled={exporting}
			onclick={startExport}
		>
			{#if exporting}
				<span class="loading loading-spinner loading-xs"></span>
				Preparing…
			{:else}
				<Download class="size-3.5" aria-hidden="true" />
				{exportLabel}
			{/if}
		</button>
	</div>
</Modal>
