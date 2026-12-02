<script lang="ts">
	// A dog's training goals on its profile (ui.md §4.5, D52, FR-11): *Set a goal*, then each goal
	// still being worked on as a card (the exercise, its stage, where, since when and the last
	// practice), the latest changed first, each opening the goal's page; ended ones wait folded
	// under *Achieved and set aside*. Setting a goal picks the exercise first; one the dog already
	// has a goal for opens that goal instead. An archived dog's goals are read, not changed.
	import { tick } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { Dog, ExerciseSummary, Goal, OwnExerciseSummary } from '@toe-beans/contracts';
	import GoalSheet from '#lib/components/goals/GoalSheet.svelte';
	import GoalStageBadge from '#lib/components/goals/GoalStageBadge.svelte';
	import Icon from '#lib/components/icon/Icon.svelte';
	import ExercisePicker from '#lib/components/planner/ExercisePicker.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import type { Pickable } from '#lib/exercises/catalogue.js';
	import { goalSummary, stageLabels } from '#lib/goals/labels.js';

	interface Props {
		dog: Dog;
		/** The latest changed first; null when they couldn't be loaded. */
		goals: Goal[] | null;
		/** For the picker; null when they couldn't be loaded. */
		exercises: { exercises: ExerciseSummary[]; own: OwnExerciseSummary[] } | null;
		timeZone: string;
		onfinished: (message: string) => void | Promise<void>;
	}

	let { dog, goals, exercises, timeZone, onfinished }: Props = $props();

	const working = $derived(goals?.filter((g) => !g.ended) ?? []);
	const ended = $derived(goals?.filter((g) => g.ended) ?? []);
	const byExercise = $derived(new Map((goals ?? []).map((g) => [g.exercise.id, g])));
	const notes = $derived(
		new Map(
			(goals ?? []).map((g) => [
				g.exercise.id,
				g.ended
					? `Goal: ${g.ended.as === 'achieved' ? 'achieved' : 'set aside'}`
					: `Goal: ${stageLabels[g.stage].label}`
			])
		)
	);

	let pickerOpen = $state(false);
	let added = $state<OwnExerciseSummary[]>([]);
	let chosen = $state<{ id: string; title: string } | null>(null);
	let sheetOpen = $state(false);
	let round = $state(0);

	async function pick(exercise: Pickable) {
		const existing = byExercise.get(exercise.id);
		if (existing) {
			await goto(resolve('/(app)/goals/[id]', { id: existing.id }));
			return;
		}
		chosen = { id: exercise.id, title: exercise.title };
		await tick();
		round++;
		sheetOpen = true;
	}

	const actionClass = 'h-auto min-h-12 max-w-full self-start py-2 text-left whitespace-normal';
</script>

{#snippet card(goal: Goal)}
	<a
		href={resolve('/(app)/goals/[id]', { id: goal.id })}
		class="flex items-center gap-3 rounded-2xl border border-border px-4 py-3 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
	>
		<span class="flex min-w-0 flex-1 flex-col gap-1">
			<span class="font-bold break-words">
				{goal.exercise.title ?? 'An exercise no longer listed'}
			</span>
			<span><GoalStageBadge stage={goal.stage} ended={goal.ended} /></span>
			{#if goal.context}<span class="break-words">{goal.context}</span>{/if}
			{#if !goal.ended}
				<span class="text-sm text-muted-foreground">{goalSummary(goal, timeZone)}</span>
			{/if}
		</span>
		<Icon name="forward" size={20} class="shrink-0 text-muted-foreground" />
	</a>
{/snippet}

<section aria-labelledby="goals-heading" class="flex flex-col gap-3">
	<h2 id="goals-heading" class="font-display text-lg font-semibold">Training goals</h2>
	{#if goals === null}
		<p role="alert" class="text-muted-foreground">
			Couldn't load the goals — check your connection, then reload.
		</p>
	{:else}
		{#if !dog.archived}
			<Button
				variant="outline"
				class={actionClass}
				aria-haspopup="dialog"
				disabled={exercises === null}
				onclick={() => (pickerOpen = true)}
			>
				<Icon name="goal" />
				Set a goal
			</Button>
		{/if}
		{#if working.length === 0 && ended.length === 0}
			<p class="text-muted-foreground">Pick a skill to work on, and note how far along it is.</p>
		{:else if working.length > 0}
			<ul class="flex flex-col gap-2" aria-label="Goals being worked on">
				{#each working as goal (goal.id)}
					<li>{@render card(goal)}</li>
				{/each}
			</ul>
		{/if}
		{#if ended.length > 0}
			<details class="group">
				<summary class="flex min-h-12 cursor-pointer items-center gap-1 font-bold">
					Achieved and set aside ({ended.length})
					<Icon name="expand" size={20} class="transition-transform group-open:rotate-180" />
				</summary>
				<ul class="flex flex-col gap-2 pt-1" aria-label="Achieved and set aside">
					{#each ended as goal (goal.id)}
						<li>{@render card(goal)}</li>
					{/each}
				</ul>
			</details>
		{/if}
	{/if}
</section>

{#if exercises}
	<ExercisePicker
		bind:open={pickerOpen}
		exercises={exercises.exercises}
		own={[...exercises.own, ...added]}
		selected={null}
		title="Choose a skill to work on"
		addable
		onadded={(e) => (added = [...added, e])}
		{notes}
		onpick={pick}
	/>
{/if}

{#key round}
	{#if chosen}
		<GoalSheet
			bind:open={sheetOpen}
			{dog}
			exercise={chosen}
			onfinished={(message) => onfinished(message)}
		/>
	{/if}
{/key}
