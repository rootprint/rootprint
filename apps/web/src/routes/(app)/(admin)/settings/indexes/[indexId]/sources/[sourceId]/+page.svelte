<script lang="ts">
	import { Trash2, RotateCcw } from 'lucide-svelte';
	import { toast } from 'svelte-sonner';

	import { goto, invalidate } from '$app/navigation';
	import { DEP } from '#lib/api/deps.js';
	import { setSourceEnabled, resetSourceCheckpoint, deleteSource } from '#lib/api/indexes.js';
	import EditSourceForm from '#lib/components/settings/indexes/EditSourceForm.svelte';
	import SourceSummary from '#lib/components/settings/indexes/SourceSummary.svelte';
	import {
		isEditableSource,
		isManagedSource,
		sourceTypeLabel
	} from '#lib/components/settings/indexes/source-form.js';
	import ConfirmModal from '#lib/components/ui/ConfirmModal.svelte';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';

	let { data } = $props();
	const indexId = $derived(data.indexId);
	const source = $derived(data.source);
	const managed = $derived(isManagedSource(source));

	let toggling = $state(false);
	async function toggleEnabled() {
		toggling = true;
		const next = !source.enabled;
		try {
			await setSourceEnabled(indexId, source.sourceId, next);
			toast.success(next ? 'Source enabled' : 'Source disabled');
			await invalidate(DEP.index(indexId));
		} catch (e) {
			toast.error(e instanceof Error ? e.message : 'Failed to update source');
		} finally {
			toggling = false;
		}
	}

	let resetOpen = $state(false);
	async function confirmReset() {
		await resetSourceCheckpoint(indexId, source.sourceId);
		toast.success('Checkpoint reset');
	}

	let deleteOpen = $state(false);
	async function confirmDelete() {
		await deleteSource(indexId, source.sourceId);
		toast.success(`Source ${source.sourceId} deleted`);
		await goto(`/settings/indexes/${indexId}?tab=sources`);
	}
</script>

<div class="settings-page flex flex-col gap-6">
	<PageHeader
		description={isEditableSource(source)
			? `Configure how this ${sourceTypeLabel(source.sourceType)} source ingests into ${indexId}.`
			: `View the source configuration for ${indexId}.`}
		actions={managed ? undefined : sourceActions}
	>
		{#snippet children()}
			<h1 class="text-h1 mt-3 flex items-center gap-3">
				<span class="font-mono break-all">{source.sourceId}</span>
				<span class="badge badge-sm {source.enabled ? 'badge-success' : 'badge-ghost'}">
					{source.enabled ? 'enabled' : 'disabled'}
				</span>
			</h1>
		{/snippet}
	</PageHeader>

	{#key source.sourceId}
		{#if isEditableSource(source)}
			<EditSourceForm {indexId} {source} />
		{:else}
			<SourceSummary {source} />
		{/if}
	{/key}
</div>

{#snippet sourceActions()}
	<div class="flex items-center gap-2">
		<button type="button" class="btn btn-ghost btn-sm" disabled={toggling} onclick={toggleEnabled}>
			{source.enabled ? 'Disable' : 'Enable'}
		</button>
		<button type="button" class="btn btn-ghost btn-sm" onclick={() => (resetOpen = true)}>
			<RotateCcw class="size-3.5" aria-hidden="true" />
			Reset checkpoint
		</button>
		<button
			type="button"
			class="btn btn-outline btn-sm btn-error"
			onclick={() => (deleteOpen = true)}
		>
			<Trash2 class="size-3.5" aria-hidden="true" />
			Delete
		</button>
	</div>
{/snippet}

<ConfirmModal
	bind:open={resetOpen}
	title="Reset checkpoint"
	confirmLabel="Reset"
	confirmingLabel="Resetting…"
	errorFallback="Failed to reset checkpoint"
	onConfirm={confirmReset}
>
	{#snippet message()}
		Reset the checkpoint for <strong class="font-mono">{source.sourceId}</strong>? Quickwit will
		re-process this source from the beginning, which may produce duplicate documents.
	{/snippet}
</ConfirmModal>

<ConfirmModal
	bind:open={deleteOpen}
	title="Delete source"
	confirmLabel="Delete"
	confirmingLabel="Deleting…"
	errorFallback="Failed to delete source"
	onConfirm={confirmDelete}
>
	{#snippet message()}
		Delete source <strong class="font-mono">{source.sourceId}</strong>? Quickwit will stop ingesting
		from it.
	{/snippet}
</ConfirmModal>
