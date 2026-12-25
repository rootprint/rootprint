<script lang="ts">
	import { Pencil, Plus, Trash2 } from 'lucide-svelte';
	import { toast } from 'svelte-sonner';
	import { SvelteSet } from 'svelte/reactivity';

	import { invalidate } from '$app/navigation';
	import {
		deleteDestination,
		testDestination,
		type AlertDestinationView
	} from '#lib/api/alert-destinations.js';
	import { DEP } from '#lib/api/deps.js';
	import CreateDestinationModal from '#lib/components/settings/alert-destinations/CreateDestinationModal.svelte';
	import { DESTINATION_TYPE_LABELS } from '#lib/components/settings/alert-destinations/destination-types.js';
	import EditDestinationModal from '#lib/components/settings/alert-destinations/EditDestinationModal.svelte';
	import ConfirmModal from '#lib/components/ui/ConfirmModal.svelte';
	import ListCard from '#lib/components/ui/ListCard.svelte';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import { formatRelativeTime } from '#lib/utils/time.js';

	let { data } = $props();

	let createOpen = $state(false);
	let editing = $state<AlertDestinationView | null>(null);
	let deleteOpen = $state(false);
	let deleteTarget = $state<AlertDestinationView | null>(null);
	const sending = new SvelteSet<number>();

	async function sendTest(id: number) {
		sending.add(id);
		try {
			await testDestination(id);
			toast.success('Test message delivered');
		} catch (e) {
			toast.error(e instanceof Error ? e.message : 'Failed to send test message');
		} finally {
			sending.delete(id);
		}
	}

	async function confirmDelete() {
		if (!deleteTarget) return;
		await deleteDestination(deleteTarget.id);
		toast.success('Destination deleted');
		await invalidate(DEP.alertDestinations);
	}

	const colTracks = 'minmax(0,1.6fr) minmax(0,0.7fr) minmax(0,1.6fr) minmax(0,0.9fr) auto';
	const row = 'col-span-full grid grid-cols-subgrid items-center px-4';
</script>

<div class="settings-page">
	<PageHeader
		title="Alert destinations"
		description="Slack channels and webhooks that alerts can be sent to."
	/>

	<div class="mt-8 flex justify-end">
		<button type="button" class="btn btn-primary btn-sm" onclick={() => (createOpen = true)}>
			<Plus class="size-3.5" aria-hidden="true" />
			Add destination
		</button>
	</div>

	<div class="mt-4 overflow-x-auto">
		<div class="min-w-[44rem]">
			<ListCard
				cols={colTracks}
				empty={data.destinations.length === 0}
				emptyMessage="No alert destinations yet."
			>
				<div class="{row} section-label py-2.5">
					<span>Name</span>
					<span>Type</span>
					<span>Host</span>
					<span>Created</span>
					<span></span>
				</div>
				{#each data.destinations as destination (destination.id)}
					{@const busy = sending.has(destination.id)}
					<div class="{row} min-h-14 py-3">
						<div class="truncate text-sm" title={destination.name}>{destination.name}</div>
						<div class="text-muted text-xs">{DESTINATION_TYPE_LABELS[destination.type]}</div>
						<div class="text-muted truncate font-mono text-xs" title={destination.host}>
							{destination.host}
						</div>
						<div class="text-subtle text-xs">{formatRelativeTime(destination.createdAt)}</div>
						<div class="flex justify-end gap-1">
							<button
								type="button"
								class="btn btn-ghost btn-sm"
								disabled={busy}
								onclick={() => sendTest(destination.id)}
							>
								{busy ? 'Sending…' : 'Send test'}
							</button>
							<button
								type="button"
								class="btn btn-square btn-ghost btn-sm"
								aria-label="Edit destination {destination.name}"
								title="Edit destination {destination.name}"
								onclick={() => (editing = destination)}
							>
								<Pencil class="size-3.5" aria-hidden="true" />
							</button>
							<button
								type="button"
								class="btn btn-square btn-ghost text-error btn-sm"
								aria-label="Delete destination {destination.name}"
								title="Delete destination {destination.name}"
								onclick={() => {
									deleteTarget = destination;
									deleteOpen = true;
								}}
							>
								<Trash2 class="size-3.5" aria-hidden="true" />
							</button>
						</div>
					</div>
				{/each}
			</ListCard>
		</div>
	</div>
</div>

<CreateDestinationModal bind:open={createOpen} />
{#if editing}
	<EditDestinationModal destination={editing} onclose={() => (editing = null)} />
{/if}

<ConfirmModal
	bind:open={deleteOpen}
	title="Delete destination"
	confirmLabel="Delete"
	confirmingLabel="Deleting…"
	errorFallback="Failed to delete destination"
	onConfirm={confirmDelete}
>
	{#snippet message()}
		Delete the destination <strong>{deleteTarget?.name ?? ''}</strong>? This cannot be undone.
	{/snippet}
</ConfirmModal>
