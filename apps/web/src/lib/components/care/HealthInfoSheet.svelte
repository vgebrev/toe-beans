<script lang="ts">
	// Editing what stays true about a dog's health (ui.md §4.5, D51): allergies, conditions,
	// medication, the microchip number, insurance. It's the dog's own field, saved against the
	// dog's ETag, so a change to the dog made elsewhere meanwhile is a conflict. Clearing it is
	// saving it empty; there's no delete step.
	import { untrack } from 'svelte';
	import { Dog, limits } from '@toe-beans/contracts';
	import RecordSheet from '#lib/components/form/RecordSheet.svelte';
	import TextField from '#lib/components/form/TextField.svelte';
	import { createApiClient } from '#lib/api-client/index.js';

	interface Props {
		open: boolean;
		dog: Dog;
		onfinished: (message: string) => void | Promise<void>;
	}

	let { open = $bindable(), dog, onfinished }: Props = $props();

	const api = createApiClient((input, init) => fetch(input, init));
	const initial = untrack(() => dog);
	let text = $state(initial.healthInfo ?? '');
	let error = $state<string | undefined>();
</script>

<RecordSheet
	bind:open
	record={initial}
	title="{initial.name}'s health info"
	description="What a vet or a sitter should know, and stays true: allergies, conditions, medication, the microchip number, insurance."
	submitLabel="Save health info"
	noun={initial.name}
	focusOnOpen
	changed={(base) => text.trim() !== (base?.healthInfo ?? '')}
	check={() => true}
	save={(base) =>
		api.send('PATCH', `/dogs/${base!.id}`, {
			body: { healthInfo: text.trim() === '' ? null : text },
			ifMatch: base!.etag,
			schema: Dog
		})}
	latest={(id) => api.get(`/dogs/${id}`, Dog)}
	load={(theirs) => {
		text = theirs.healthInfo ?? '';
		error = undefined;
	}}
	showFieldErrors={(fields) => {
		error = fields['healthInfo']?.[0];
		return !!error;
	}}
	whoChanged={() => 'Someone'}
	saved={() => `Saved ${initial.name}'s health info.`}
	deleted={() => ''}
	{onfinished}
>
	<TextField
		id="health-info"
		label="Health info"
		multiline
		bind:value={text}
		{error}
		max={limits.healthInfo}
		oninput={() => (error = undefined)}
	/>
</RecordSheet>
