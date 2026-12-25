<script lang="ts">
	import { invalidate } from '$app/navigation';
	import { createDestination } from '#lib/api/alert-destinations.js';
	import { DEP } from '#lib/api/deps.js';
	import Field from '#lib/components/ui/Field.svelte';
	import FormModal from '#lib/components/ui/FormModal.svelte';
	import SelectField from '#lib/components/ui/SelectField.svelte';
	import { createAlertDestinationSchema, DESTINATION_TYPES } from 'api/schemas';
	import { DESTINATION_TYPE_LABELS } from './destination-types.js';

	let { open = $bindable(false) }: { open?: boolean } = $props();

	let type = $state('slack');
	let name = $state('');
	let url = $state('');
</script>

<FormModal
	bind:open
	title="Add destination"
	submitLabel="Add"
	busyLabel="Adding…"
	schema={createAlertDestinationSchema}
	values={() => ({ type, name, url })}
	onclose={() => {
		type = 'slack';
		name = '';
		url = '';
	}}
	submit={async (input) => {
		await createDestination(input);
		await invalidate(DEP.alertDestinations);
	}}
>
	{#snippet fields(errors)}
		<SelectField
			label="Type"
			bind:value={type}
			options={DESTINATION_TYPES.map((t) => ({ value: t, label: DESTINATION_TYPE_LABELS[t] }))}
			error={errors.type}
		/>

		<Field
			label="Name"
			placeholder="Ops alerts"
			autocomplete="off"
			bind:value={name}
			error={errors.name}
			required
		/>

		<Field
			label="URL"
			type="text"
			placeholder={type === 'slack'
				? 'https://hooks.slack.com/services/…'
				: 'https://example.com/hook'}
			autocomplete="off"
			bind:value={url}
			error={errors.url}
			hint={type === 'slack'
				? 'Mattermost URLs work too, and Discord URLs ending in /slack.'
				: 'Receives a JSON POST. Put any token in the path or query.'}
			required
		/>
	{/snippet}
</FormModal>
