<script lang="ts">
	import { untrack } from 'svelte';

	import { invalidate } from '$app/navigation';
	import { updateDestination, type AlertDestinationView } from '#lib/api/alert-destinations.js';
	import { DEP } from '#lib/api/deps.js';
	import Field from '#lib/components/ui/Field.svelte';
	import FormModal from '#lib/components/ui/FormModal.svelte';
	import { updateAlertDestinationSchema } from 'api/schemas';

	/** Mount one per edit: the fields start from `destination` and don't follow it. */
	let { destination, onclose }: { destination: AlertDestinationView; onclose: () => void } =
		$props();

	let open = $state(true);
	let name = $state(untrack(() => destination.name));
	let url = $state('');
</script>

<FormModal
	bind:open
	title="Edit destination"
	submitLabel="Save"
	busyLabel="Saving…"
	schema={updateAlertDestinationSchema}
	values={() => ({ name, ...(url.trim() ? { url } : {}) })}
	{onclose}
	submit={async (patch) => {
		await updateDestination(destination.id, patch);
		await invalidate(DEP.alertDestinations);
	}}
>
	{#snippet fields(errors)}
		<Field label="Name" autocomplete="off" bind:value={name} error={errors.name} required />

		<Field
			label="URL"
			type="text"
			autocomplete="off"
			bind:value={url}
			error={errors.url}
			hint="Leave empty to keep the saved URL on {destination.host}."
		/>
	{/snippet}
</FormModal>
