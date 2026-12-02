<script lang="ts">
	// The exercise library (ui.md §4.6, FR-03): a skill-area filter, then a card per exercise with
	// its title, goal and duration. The library's exercises are read-only; the household's own
	// (architecture D49) come first under *Your household's*, marked as theirs, and *Add your own
	// exercise* opens the same sheet as the picker. Archived ones wait, folded, at the end.
	import { invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type {
		ExerciseSummary,
		OwnExercise,
		OwnExerciseSummary,
		SkillArea
	} from '@toe-beans/contracts';
	import OwnExerciseSheet from '#lib/components/exercises/OwnExerciseSheet.svelte';
	import FilterSheet from '#lib/components/filter/FilterSheet.svelte';
	import Icon from '#lib/components/icon/Icon.svelte';
	import BackLink from '#lib/components/shell/BackLink.svelte';
	import PageHeader from '#lib/components/shell/PageHeader.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { skillAreaLabels, skillAreas } from '#lib/exercises/skill-areas.js';
	import { notesSummary } from '#lib/markdown/notes.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const ALL = 'all';
	const OWN = 'own';

	/** The filter lives in the URL, so a choice is a plain link and a reload keeps it. */
	const libraryHref = (area: SkillArea | typeof OWN | null) =>
		`${resolve('/(app)/library')}${area ? `?area=${area}` : ''}`;

	const areaOptions = [
		{ id: ALL, label: 'All areas', href: libraryHref(null) },
		{ id: OWN, label: "Your household's", href: libraryHref(OWN) },
		...skillAreas.map((area, i) => ({
			id: area,
			label: skillAreaLabels[area],
			href: libraryHref(area),
			divider: i === 0
		}))
	];

	const current = $derived(data.own.filter((e) => !e.archived));
	const archived = $derived(data.own.filter((e) => e.archived));
	const shown = $derived(
		data.ownOnly ? [] : data.area ? skillAreas.filter((a) => a === data.area) : skillAreas
	);
	const inArea = (area: SkillArea) => data.exercises?.filter((e) => e.skillArea === area) ?? [];
	const ownInArea = (area: SkillArea) => current.filter((e) => e.skillArea === area);

	let addOpen = $state(false);
	let addRound = $state(0);
	let added = $state<OwnExercise | null>(null);

	function openAdd() {
		addRound++;
		addOpen = true;
	}

	async function saved(exercise: OwnExercise) {
		added = exercise;
		await invalidateAll();
	}
</script>

<svelte:head><title>Exercise library · Toe Beans</title></svelte:head>

{#snippet card(exercise: ExerciseSummary)}
	<li>
		<a
			href={resolve('/(app)/library/[id]', { id: exercise.id })}
			class="flex min-h-16 items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3"
		>
			<span class="flex min-w-0 flex-1 flex-col gap-1">
				<span class="font-bold">{exercise.title}</span>
				<span class="line-clamp-2 text-sm text-muted-foreground">{exercise.goal}</span>
				<span class="flex flex-wrap gap-2 text-sm font-bold">
					<span class="rounded-full bg-soft px-3 py-0.5">{exercise.suggestedDurationMin} min</span>
					{#if exercise.draft}
						<span class="rounded-full border border-border px-3 py-0.5 text-muted-foreground">
							Draft
						</span>
					{/if}
				</span>
			</span>
			<Icon name="forward" class="text-muted-foreground" />
		</a>
	</li>
{/snippet}

{#snippet ownCard(exercise: OwnExerciseSummary)}
	<li>
		<a
			href={resolve('/(app)/library/[id]', { id: exercise.id })}
			class="flex min-h-16 items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3"
		>
			<span class="flex min-w-0 flex-1 flex-col gap-1">
				<span class="font-bold break-words">{exercise.title}</span>
				{#if exercise.notes}
					<span class="line-clamp-2 text-sm text-muted-foreground">
						{notesSummary(exercise.notes)}
					</span>
				{/if}
				<span class="flex flex-wrap gap-2 text-sm font-bold">
					<span class="rounded-full bg-soft px-3 py-0.5 text-primary">Your household's</span>
					{#if exercise.archived}
						<span class="rounded-full border border-border px-3 py-0.5 text-muted-foreground">
							Archived
						</span>
					{/if}
				</span>
			</span>
			<Icon name="forward" class="text-muted-foreground" />
		</a>
	</li>
{/snippet}

{#snippet heading(id: string, text: string)}
	<h2 {id} class="text-sm font-extrabold tracking-wide text-muted-foreground uppercase">{text}</h2>
{/snippet}

<PageHeader title="Exercise library">
	<BackLink href={resolve('/(app)/more')} label="More" />
</PageHeader>

<div class="flex flex-col gap-6 pt-2">
	<div class="flex px-4">
		<FilterSheet
			title="Skill area"
			options={areaOptions}
			selected={data.ownOnly ? OWN : (data.area ?? ALL)}
		/>
	</div>

	<div class="flex flex-col gap-6 px-4">
		{#if data.exercises === null}
			<p role="alert" class="rounded-2xl border border-border bg-soft px-4 py-3">
				Couldn't load the library — check your connection, then reload.
			</p>
		{:else}
			<div class="flex flex-col gap-3">
				<Button variant="outline" class="w-full" aria-haspopup="dialog" onclick={openAdd}>
					<Icon name="add" />
					Add your own exercise
				</Button>
				<div aria-live="polite" class="empty:hidden">
					{#if added}
						<p
							class="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-soft px-4 py-3"
						>
							<span>Added “{added.title}”.</span>
							<a
								href={resolve('/(app)/library/[id]', { id: added.id })}
								class="flex min-h-12 items-center font-bold text-primary underline"
							>
								Open it
							</a>
						</p>
					{/if}
				</div>
			</div>

			{#if !data.area && current.length > 0}
				<section aria-labelledby="area-own" class="flex flex-col gap-3">
					{@render heading('area-own', "Your household's")}
					<ul class="flex flex-col gap-3">
						{#each current as exercise (exercise.id)}
							{@render ownCard(exercise)}
						{/each}
					</ul>
				</section>
			{:else if data.ownOnly && archived.length === 0}
				<p class="text-muted-foreground">
					Nothing of your own yet. Add an exercise the library doesn't have, and plan and log it
					like any other.
				</p>
			{/if}

			{#each shown as area (area)}
				{@const exercises = inArea(area)}
				{@const own = data.area ? ownInArea(area) : []}
				{#if exercises.length > 0 || own.length > 0}
					<section aria-labelledby="area-{area}" class="flex flex-col gap-3">
						{@render heading(`area-${area}`, skillAreaLabels[area])}
						<ul class="flex flex-col gap-3">
							{#each own as exercise (exercise.id)}
								{@render ownCard(exercise)}
							{/each}
							{#each exercises as exercise (exercise.id)}
								{@render card(exercise)}
							{/each}
						</ul>
					</section>
				{:else if data.area}
					<p class="text-muted-foreground">No exercises for this skill area yet.</p>
				{/if}
			{/each}

			{#if !data.area && archived.length > 0}
				<details class="group flex flex-col gap-3">
					<summary
						class="flex min-h-12 cursor-pointer list-none items-center gap-2 text-sm font-extrabold tracking-wide text-muted-foreground uppercase"
					>
						<Icon name="forward" size={20} class="transition-transform group-open:rotate-90" />
						Archived ({archived.length})
					</summary>
					<ul class="flex flex-col gap-3 pt-3">
						{#each archived as exercise (exercise.id)}
							{@render ownCard(exercise)}
						{/each}
					</ul>
				</details>
			{/if}
		{/if}
	</div>
</div>

{#if data.exercises}
	{#key addRound}
		<OwnExerciseSheet bind:open={addOpen} library={data.exercises} own={data.own} onsaved={saved} />
	{/key}
{/if}
