<script lang="ts">
	// Setting a goal or updating one (ui.md §4.5, D52): *How far along* as three chips with a line
	// each, and *Where* as one line. For a library exercise the update shows its *You're ready to
	// move on when*, folded; at *Reliable* it leads with *Move on to somewhere new*, which clears
	// *Where* and sets *Developing*. Saving, conflicts and *See their version* are RecordSheet's.
	import { tick, untrack } from 'svelte';
	import { Goal, limits, type GoalStage } from '@toe-beans/contracts';
	import RecordSheet from '#lib/components/form/RecordSheet.svelte';
	import TextField from '#lib/components/form/TextField.svelte';
	import Icon from '#lib/components/icon/Icon.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { createApiClient } from '#lib/api-client/index.js';
	import { GOAL_STAGES, stageLabels } from '#lib/goals/labels.js';

	interface Props {
		open: boolean;
		/** The goal to update; setting a new one without it. */
		goal?: Goal | null;
		/** For a new goal: the dog and the chosen exercise. */
		dog: { id: string; name: string };
		exercise: { id: string; title: string };
		onfinished: (message: string, goal: Goal | null) => void | Promise<void>;
	}

	let { open = $bindable(), goal = null, dog, exercise, onfinished }: Props = $props();

	const api = createApiClient((input, init) => fetch(input, init));

	const initial = untrack(() => goal);
	const valuesOf = (g: Goal | null) => ({
		stage: (g?.stage ?? 'introduced') as GoalStage,
		context: g?.context ?? ''
	});
	let values = $state(valuesOf(initial));
	let errors = $state<{ stage?: string; context?: string }>({});
	let lastSaved = $state<Goal | null>(null);

	const same = (base: Goal) =>
		values.stage === base.stage && values.context.trim() === (base.context ?? '');
	const body = () => ({
		stage: values.stage,
		context: values.context.trim() === '' ? null : values.context
	});

	/** Reliable here, so on to somewhere new: clear *Where*, focus it, and start at Developing. */
	async function moveOn() {
		values = { stage: 'developing', context: '' };
		errors = {};
		await tick();
		document.getElementById('goal-context')?.focus();
	}

	const pill =
		'flex min-h-12 cursor-pointer items-start gap-3 rounded-2xl border px-4 py-2 has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50';
</script>

<RecordSheet
	bind:open
	record={initial}
	title={initial ? `${dog.name} · ${exercise.title}` : `Set a goal for ${dog.name}`}
	description={initial ? undefined : exercise.title}
	submitLabel={initial ? 'Save' : 'Set goal'}
	noun="this goal"
	focusOnOpen={false}
	changed={(base) => base === null || !same(base)}
	check={() => {
		const next: typeof errors = {};
		if ([...values.context.trim()].length > limits.goalContext) {
			next.context = `Keep this to ${limits.goalContext} characters.`;
		}
		errors = next;
		return Object.keys(next).length === 0;
	}}
	save={async (base) => {
		const result = base
			? await api.send('PATCH', `/goals/${base.id}`, {
					body: body(),
					ifMatch: base.etag,
					schema: Goal
				})
			: await api.send('POST', `/dogs/${dog.id}/goals`, {
					body: { exerciseId: exercise.id, ...body() },
					schema: Goal
				});
		if (result.ok) lastSaved = result.data;
		return result;
	}}
	latest={(id) => api.get(`/goals/${id}`, Goal)}
	load={(theirs) => {
		values = valuesOf(theirs);
		errors = {};
	}}
	showFieldErrors={(fields) => {
		errors = { stage: fields['stage']?.[0], context: fields['context']?.[0] };
		return !!(fields['stage'] || fields['context']);
	}}
	whoChanged={(theirs) => theirs.history[0]?.by ?? 'Someone'}
	saved={(saved, edited) =>
		edited
			? `Saved: ${stageLabels[saved.stage].label}${saved.context ? `, ${saved.context}` : ''}.`
			: `Set a goal for ${exercise.title}.`}
	deleted={() => ''}
	onfinished={(message) => onfinished(message, lastSaved)}
>
	{#if initial?.stage === 'reliable' && values.stage === 'reliable'}
		<Button type="button" variant="outline" class="self-start" onclick={moveOn}>
			<Icon name="move-on" />
			Move on to somewhere new
		</Button>
	{/if}

	<fieldset
		class="flex flex-col gap-2"
		aria-describedby={errors.stage ? 'goal-stage-error' : undefined}
	>
		<legend class="mb-2 font-bold">How far along</legend>
		{#each GOAL_STAGES as stage (stage)}
			<label
				class={[
					pill,
					values.stage === stage
						? 'border-primary bg-primary text-primary-foreground'
						: 'border-border'
				]}
			>
				<input
					type="radio"
					name="goal-stage"
					value={stage}
					class="sr-only"
					checked={values.stage === stage}
					onchange={() => {
						values.stage = stage;
						errors = { ...errors, stage: undefined };
					}}
				/>
				<span class="flex flex-col">
					<span class="font-bold">{stageLabels[stage].label}</span>
					<span class="text-sm">{stageLabels[stage].hint}</span>
				</span>
			</label>
		{/each}
		{#if errors.stage}
			<p id="goal-stage-error" class="text-sm text-destructive">{errors.stage}</p>
		{/if}
	</fieldset>

	{#if initial?.exercise.successCriteria}
		<details class="rounded-2xl border border-border bg-soft px-4 py-2">
			<summary class="flex min-h-12 cursor-pointer items-center font-bold">
				You're ready to move on when
			</summary>
			<p class="pb-2">{initial.exercise.successCriteria}</p>
		</details>
	{/if}

	<TextField
		id="goal-context"
		label="Where"
		optional
		bind:value={values.context}
		error={errors.context}
		hint="Where and with what going on, like “in the kitchen, no distractions”."
		max={limits.goalContext}
		oninput={() => (errors = { ...errors, context: undefined })}
	/>
</RecordSheet>
