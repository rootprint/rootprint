<script lang="ts">
	import { Info, TriangleAlert } from 'lucide-svelte';
	import { toast } from 'svelte-sonner';

	import { invalidate } from '$app/navigation';
	import { DEP } from '#lib/api/deps.js';
	import { updateSource } from '#lib/api/indexes.js';
	import { updateSourceSchema } from 'api/schemas';
	import type { SourceDetail } from 'api/types';
	import { FormSubmission } from './form-submission.svelte.js';
	import SourceFields from './SourceFields.svelte';
	import { parseSourceForm, sourceDetailToForm } from './source-form';

	let { indexId, source }: { indexId: string; source: SourceDetail } = $props();

	// Editable local copy seeded from the loaded source. The parent remounts this
	// component via {#key source.sourceId} when navigating between sources, so we
	// intentionally only seed from the initial prop value here.
	// svelte-ignore state_referenced_locally
	let form = $state(sourceDetailToForm(source));
	const submission = new FormSubmission();
	const { fieldErrors, formError, submitting } = $derived(submission);

	async function onsubmit(e: SubmitEvent) {
		e.preventDefault();

		const input = parseSourceForm(form);
		if ('error' in input) return submission.reset({ clientParams: input.error });

		await submission.submit({
			schema: updateSourceSchema,
			input,
			fallback: 'Failed to update source',
			save: async (value) => {
				await updateSource(indexId, source.sourceId, value);
				toast.success('Source updated');
				await invalidate(DEP.index(indexId));
			}
		});
	}
</script>

<form
	{onsubmit}
	class="border-line rounded-box bg-base-100 divide-line flex flex-col divide-y border"
>
	{#if formError}
		<div bind:this={submission.alertEl} role="alert" class="alert alert-error mx-4 mt-4 text-sm">
			{formError}
		</div>
	{/if}

	{#if source.hasUnsupportedConfig}
		<div class="text-warning-ink flex items-start gap-2 px-4 py-3 text-xs">
			<TriangleAlert class="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
			<p>
				This source has connection settings Rootprint can't display (for example, multiple
				notifications). Saving here will replace them with the values shown below.
			</p>
		</div>
	{/if}
	<SourceFields bind:form {fieldErrors} mode="edit" />

	<div class="flex items-center justify-between gap-3 px-4 py-3">
		<p class="text-muted flex items-center gap-1.5 text-xs">
			<Info class="size-3.5 shrink-0" aria-hidden="true" />
			Changing connection settings may reset this source's ingestion checkpoint.
		</p>
		<button type="submit" class="btn btn-primary btn-sm" disabled={submitting}>
			{#if submitting}
				<span class="loading loading-spinner loading-xs"></span>
				Saving…
			{:else}
				Save changes
			{/if}
		</button>
	</div>
</form>
