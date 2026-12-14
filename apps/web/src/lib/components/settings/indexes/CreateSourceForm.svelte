<script lang="ts">
	import { toast } from 'svelte-sonner';

	import { goto, invalidate } from '$app/navigation';
	import { DEP } from '#lib/api/deps.js';
	import { createSource } from '#lib/api/indexes.js';
	import { createSourceSchema } from 'api/schemas';
	import type { IndexDetail } from 'api/types';
	import { FormSubmission } from './form-submission.svelte.js';
	import SourceFields from './SourceFields.svelte';
	import { emptySourceForm, parseSourceForm } from './source-form';

	let { detail }: { detail: IndexDetail } = $props();

	let form = $state(emptySourceForm());
	const submission = new FormSubmission();
	const { fieldErrors, formError, submitting } = $derived(submission);

	async function onsubmit(e: SubmitEvent) {
		e.preventDefault();

		const input = parseSourceForm(form);
		if ('error' in input) return submission.reset({ clientParams: input.error });

		await submission.submit({
			schema: createSourceSchema,
			input: { sourceId: form.sourceId.trim(), ...input },
			fallback: 'Failed to create source',
			save: async (value) => {
				await createSource(detail.indexId, value);
				toast.success('Source created');
				await invalidate(DEP.index(detail.indexId));
				await goto(`/settings/indexes/${encodeURIComponent(detail.indexId)}?tab=sources`);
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

	<SourceFields bind:form {fieldErrors} mode="create" />

	<div class="flex justify-end gap-2 px-4 py-3">
		<a
			href={`/settings/indexes/${encodeURIComponent(detail.indexId)}?tab=sources`}
			class="btn btn-ghost btn-sm"
		>
			Cancel
		</a>
		<button type="submit" class="btn btn-primary btn-sm" disabled={submitting}>
			{#if submitting}
				<span class="loading loading-spinner loading-xs"></span>
				Creating…
			{:else}
				Create source
			{/if}
		</button>
	</div>
</form>
