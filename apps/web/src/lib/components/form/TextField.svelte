<script lang="ts">
	// One labelled field (ui.md §5.1): the label above, "(optional)" where it is, a hint or the
	// field's message under it, tied to it by aria-describedby. A single line, a textarea, or a
	// date; the value is bound.
	import type { HTMLInputAttributes } from 'svelte/elements';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Label } from '#lib/components/ui/label/index.js';
	import { Textarea } from '#lib/components/ui/textarea/index.js';

	interface Props {
		id: string;
		label: string;
		value: string;
		error?: string | undefined;
		hint?: string | undefined;
		optional?: boolean;
		multiline?: boolean;
		max?: number | undefined;
		type?: 'text' | 'tel' | 'email' | 'date';
		inputmode?: HTMLInputAttributes['inputmode'];
		autocomplete?: HTMLInputAttributes['autocomplete'];
		/** The latest day a date field takes. */
		maxDate?: string | undefined;
		class?: string;
		oninput?: () => void;
	}

	let {
		id,
		label,
		value = $bindable(),
		error,
		hint,
		optional = false,
		multiline = false,
		max,
		type = 'text',
		inputmode,
		autocomplete = 'off',
		maxDate,
		class: className = '',
		oninput
	}: Props = $props();

	const describedBy = $derived(error ? `${id}-error` : hint ? `${id}-hint` : undefined);
</script>

<div class="flex flex-col gap-2 {className}">
	<Label for={id} class="font-bold">
		{label}
		{#if optional}<span class="font-normal text-muted-foreground">(optional)</span>{/if}
	</Label>
	{#if multiline}
		<Textarea
			{id}
			class="min-h-24"
			maxlength={max}
			bind:value
			{oninput}
			aria-invalid={error ? 'true' : undefined}
			aria-describedby={describedBy}
		/>
	{:else}
		<Input
			{id}
			{type}
			{inputmode}
			{autocomplete}
			maxlength={type === 'date' ? undefined : max}
			max={type === 'date' ? maxDate : undefined}
			bind:value
			{oninput}
			aria-invalid={error ? 'true' : undefined}
			aria-describedby={describedBy}
		/>
	{/if}
	{#if error}
		<p id="{id}-error" class="text-sm text-destructive">{error}</p>
	{:else if hint}
		<p id="{id}-hint" class="text-sm text-muted-foreground">{hint}</p>
	{/if}
</div>
