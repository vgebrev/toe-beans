<script lang="ts">
	// Adding or editing one of a dog's weights (ui.md §4.5, D51): the day, kg as typed (a point
	// or a comma), and a note if they like. Saving, conflicts and deleting are RecordSheet's.
	import { untrack } from 'svelte';
	import { Weight, limits } from '@toe-beans/contracts';
	import RecordSheet from '#lib/components/form/RecordSheet.svelte';
	import TextField from '#lib/components/form/TextField.svelte';
	import { createApiClient } from '#lib/api-client/index.js';
	import { formatDate } from '#lib/planner/dates.js';
	import { formatKg, kgText, parseKg } from '#lib/care/records.js';

	interface Props {
		open: boolean;
		dog: { id: string; name: string };
		weight?: Weight | null;
		/** Today on the household's calendar: a new entry's day, and the latest one can be. */
		today: string;
		onfinished: (message: string) => void | Promise<void>;
	}

	let { open = $bindable(), dog, weight = null, today, onfinished }: Props = $props();

	const api = createApiClient((input, init) => fetch(input, init));

	type Field = 'date' | 'kg' | 'note';
	const valuesOf = (w: Weight | null): Record<Field, string> => ({
		date: w?.date ?? untrack(() => today),
		kg: w ? kgText(w.kg) : '',
		note: w?.note ?? ''
	});

	const initial = untrack(() => weight);
	let values = $state(valuesOf(initial));
	let errors = $state<Partial<Record<Field, string>>>({});

	const same = (base: Weight) =>
		values.date === base.date &&
		parseKg(values.kg) === base.kg &&
		values.note.trim() === (base.note ?? '');
	const body = () => ({
		date: values.date,
		kg: parseKg(values.kg)!,
		note: values.note.trim() === '' ? null : values.note
	});
	const clear = (field: Field) => () => (errors = { ...errors, [field]: undefined });
	const named = $derived(initial ? `the weight from ${formatDate(initial.date)}` : 'this weight');
</script>

<RecordSheet
	bind:open
	record={initial}
	title={initial ? `${dog.name}'s weight` : `Add ${dog.name}'s weight`}
	submitLabel={initial ? 'Save weight' : 'Add weight'}
	noun="this weight"
	focusOnOpen={!initial}
	deleting={{
		title: `Delete ${named}?`,
		description: `It goes from ${dog.name}'s weights for everyone in your household.`,
		label: 'Delete this weight',
		action: 'Delete weight'
	}}
	changed={(base) => base === null || !same(base)}
	check={() => {
		const next: Partial<Record<Field, string>> = {};
		if (!values.date) next.date = 'Choose the day.';
		if (parseKg(values.kg) === null) next.kg = 'Enter the weight in kg, such as 12.4.';
		errors = next;
		return Object.keys(next).length === 0;
	}}
	save={(base) =>
		base
			? api.send('PATCH', `/weights/${base.id}`, {
					body: body(),
					ifMatch: base.etag,
					schema: Weight
				})
			: api.send('POST', `/dogs/${dog.id}/weights`, { body: body(), schema: Weight })}
	latest={(id) => api.get(`/weights/${id}`, Weight)}
	remove={(base) => api.send('DELETE', `/weights/${base.id}`, { ifMatch: base.etag })}
	load={(theirs) => {
		values = valuesOf(theirs);
		errors = {};
	}}
	showFieldErrors={(fields) => {
		errors = { date: fields['date']?.[0], kg: fields['kg']?.[0], note: fields['note']?.[0] };
		return !!(fields['date'] || fields['kg'] || fields['note']);
	}}
	whoChanged={(theirs) => theirs.updatedBy}
	saved={(saved, edited) =>
		edited
			? `Saved ${dog.name}'s weight.`
			: `Added ${formatKg(saved.kg)} for ${dog.name}, ${formatDate(saved.date)}.`}
	deleted={(base) => `Deleted the weight from ${formatDate(base.date)}.`}
	{onfinished}
>
	<div class="grid grid-cols-2 gap-3">
		<TextField
			id="weight-kg"
			label="Weight (kg)"
			inputmode="decimal"
			bind:value={values.kg}
			error={errors.kg}
			oninput={clear('kg')}
		/>
		<TextField
			id="weight-date"
			label="Day"
			type="date"
			maxDate={today}
			bind:value={values.date}
			error={errors.date}
			oninput={clear('date')}
		/>
	</div>
	<TextField
		id="weight-note"
		label="Note"
		optional
		bind:value={values.note}
		error={errors.note}
		hint="Like “at the vet” or “after dinner”."
		max={limits.weightNote}
		oninput={clear('note')}
	/>
</RecordSheet>
