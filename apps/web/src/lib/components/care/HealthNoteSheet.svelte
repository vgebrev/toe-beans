<script lang="ts">
	// Adding or editing one of a dog's dated health notes (ui.md §4.5, D51): what happened or what
	// the vet said, on a day. Saving, conflicts and deleting are RecordSheet's.
	import { untrack } from 'svelte';
	import { HealthNote, limits } from '@toe-beans/contracts';
	import RecordSheet from '#lib/components/form/RecordSheet.svelte';
	import TextField from '#lib/components/form/TextField.svelte';
	import { createApiClient } from '#lib/api-client/index.js';
	import { formatDate } from '#lib/planner/dates.js';

	interface Props {
		open: boolean;
		dog: { id: string; name: string };
		note?: HealthNote | null;
		today: string;
		onfinished: (message: string) => void | Promise<void>;
	}

	let { open = $bindable(), dog, note = null, today, onfinished }: Props = $props();

	const api = createApiClient((input, init) => fetch(input, init));

	type Field = 'date' | 'text';
	const valuesOf = (n: HealthNote | null): Record<Field, string> => ({
		date: n?.date ?? untrack(() => today),
		text: n?.text ?? ''
	});

	const initial = untrack(() => note);
	let values = $state(valuesOf(initial));
	let errors = $state<Partial<Record<Field, string>>>({});

	const body = () => ({ date: values.date, text: values.text });
	const clear = (field: Field) => () => (errors = { ...errors, [field]: undefined });
	const named = $derived(initial ? `the note from ${formatDate(initial.date)}` : 'this note');
</script>

<RecordSheet
	bind:open
	record={initial}
	title={initial ? 'Health note' : `Add a health note for ${dog.name}`}
	description="For what happened when: a limp, an upset tummy, what the vet said."
	submitLabel={initial ? 'Save note' : 'Add note'}
	noun="this note"
	deleting={{
		title: `Delete ${named}?`,
		description: `It goes from ${dog.name}'s health notes for everyone in your household.`,
		label: 'Delete this note',
		action: 'Delete note'
	}}
	changed={(base) => base === null || values.date !== base.date || values.text.trim() !== base.text}
	check={() => {
		const next: Partial<Record<Field, string>> = {};
		if (!values.date) next.date = 'Choose the day.';
		if (values.text.trim() === '') next.text = 'Say what happened or what the vet said.';
		errors = next;
		return Object.keys(next).length === 0;
	}}
	save={(base) =>
		base
			? api.send('PATCH', `/health-notes/${base.id}`, {
					body: body(),
					ifMatch: base.etag,
					schema: HealthNote
				})
			: api.send('POST', `/dogs/${dog.id}/health-notes`, { body: body(), schema: HealthNote })}
	latest={(id) => api.get(`/health-notes/${id}`, HealthNote)}
	remove={(base) => api.send('DELETE', `/health-notes/${base.id}`, { ifMatch: base.etag })}
	load={(theirs) => {
		values = valuesOf(theirs);
		errors = {};
	}}
	showFieldErrors={(fields) => {
		errors = { date: fields['date']?.[0], text: fields['text']?.[0] };
		return !!(fields['date'] || fields['text']);
	}}
	whoChanged={(theirs) => theirs.updatedBy}
	saved={(saved, edited) =>
		edited
			? 'Saved the health note.'
			: `Added a health note for ${dog.name}, ${formatDate(saved.date)}.`}
	deleted={(base) => `Deleted the note from ${formatDate(base.date)}.`}
	{onfinished}
>
	<TextField
		id="health-note-date"
		label="Day"
		type="date"
		maxDate={today}
		class="max-w-48"
		bind:value={values.date}
		error={errors.date}
		oninput={clear('date')}
	/>
	<TextField
		id="health-note-text"
		label="Note"
		multiline
		bind:value={values.text}
		error={errors.text}
		max={limits.healthNote}
		oninput={clear('text')}
	/>
</RecordSheet>
