import { tick } from 'svelte';
import * as v from 'valibot';

import { issuesToFieldErrors, toFormErrors } from '#lib/api/errors.js';

export class FormSubmission {
	submitting = $state(false);
	fieldErrors = $state<Record<string, string>>({});
	formError = $state<string | null>(null);
	alertEl?: HTMLElement;

	reset(fieldErrors: Record<string, string> = {}) {
		this.fieldErrors = fieldErrors;
		this.formError = null;
	}

	async #showError(message: string) {
		this.formError = message;
		// The alert can be above the viewport on long forms.
		await tick();
		this.alertEl?.scrollIntoView({ block: 'nearest' });
	}

	async submit<TSchema extends v.GenericSchema>(options: {
		schema: TSchema;
		input: v.InferInput<TSchema>;
		mapIssues?: typeof issuesToFieldErrors;
		fallback: string;
		save: (value: v.InferOutput<TSchema>) => Promise<void>;
	}) {
		this.reset();
		const { schema, input, mapIssues = issuesToFieldErrors, fallback, save } = options;
		const parsed = v.safeParse(schema, input);
		if (!parsed.success) {
			this.fieldErrors = mapIssues(parsed.issues);
			await this.#showError('Please fix the highlighted fields.');
			return;
		}

		this.submitting = true;
		try {
			await save(parsed.output);
		} catch (err) {
			const errors = toFormErrors(err, fallback);
			this.fieldErrors = errors.fieldErrors;
			await this.#showError(errors.message);
		} finally {
			this.submitting = false;
		}
	}
}
