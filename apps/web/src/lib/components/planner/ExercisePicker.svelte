<script lang="ts">
	// Picking an exercise in its own sheet (ui.md J3, J4, §5.1): a search box over the household's
	// own exercises, listed first under *Your household's*, and the whole library under skill-area
	// headings like the library page (architecture D49). No area filter: it would be a sheet on a
	// sheet, and search covers it. Choosing one closes the sheet and returns to the form, whose
	// button saves. With `addable`, a search that finds nothing offers to add it as the household's
	// own, and *Add your own exercise* ends the list; saving one chooses it. As History's exercise
	// filter it starts with *All exercises* (§5.1).
	import { tick } from 'svelte';
	import type { ExerciseSummary, OwnExerciseSummary } from '@toe-beans/contracts';
	import OwnExerciseSheet from '#lib/components/exercises/OwnExerciseSheet.svelte';
	import Icon from '#lib/components/icon/Icon.svelte';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Label } from '#lib/components/ui/label/index.js';
	import * as Sheet from '#lib/components/ui/sheet/index.js';
	import { fold, type Pickable } from '#lib/exercises/catalogue.js';
	import { skillAreaLabels, skillAreas } from '#lib/exercises/skill-areas.js';
	import { notesSummary } from '#lib/markdown/notes.js';

	interface Props {
		open: boolean;
		exercises: readonly ExerciseSummary[];
		/** The household's own. Archived ones are left out unless `archived` says otherwise. */
		own?: readonly OwnExerciseSummary[];
		selected: string | null;
		onpick: (exercise: Pickable) => void;
		/** A filter's first row, such as "All exercises", chosen when `selected` is null. */
		all?: { label: string; onpick: () => void };
		title?: string;
		/** Offers adding the household's own exercise; saving one chooses it. */
		addable?: boolean;
		/** Lists archived own exercises too, as History's filter does for what's been logged. */
		archived?: boolean;
		/** A new own exercise, before it's chosen, so the page can list it too. */
		onadded?: (exercise: OwnExerciseSummary) => void;
		/** A line about some exercises, by ID, such as a goal's stage on the dog profile (D52). */
		notes?: ReadonlyMap<string, string>;
	}

	let {
		open = $bindable(),
		exercises,
		own = [],
		selected,
		onpick,
		all,
		title = 'Choose an exercise',
		addable = false,
		archived = false,
		onadded,
		notes
	}: Props = $props();

	let query = $state('');
	let addOpen = $state(false);
	let addTitle = $state('');
	/** Remounts the add sheet, so each opening starts afresh. */
	let addRound = $state(0);

	const matches = (text: string) => query.trim() === '' || fold(text).includes(fold(query));
	const ownShown = $derived(
		own.filter((e) => (archived || !e.archived) && matches(`${e.title} ${e.notes ?? ''}`))
	);
	const shown = $derived(exercises.filter((e) => matches(`${e.title} ${e.goal}`)));
	const groups = $derived(
		skillAreas
			.map((area) => ({ area, exercises: shown.filter((e) => e.skillArea === area) }))
			.filter((g) => g.exercises.length > 0)
	);
	const nothing = $derived(ownShown.length === 0 && groups.length === 0);

	function pick(exercise: Pickable) {
		open = false;
		onpick(exercise);
	}

	/** One sheet at a time: the picker closes before the add sheet opens. */
	async function add(name: string) {
		open = false;
		await tick();
		addTitle = name;
		addRound++;
		addOpen = true;
	}

	const row = (chosen: boolean) => [
		'flex min-h-16 w-full items-center gap-3 rounded-2xl border px-4 py-3 text-left',
		chosen ? 'border-primary bg-soft' : 'border-border bg-card'
	];
</script>

{#snippet heading(id: string, text: string)}
	<h3 {id} class="text-sm font-extrabold tracking-wide text-muted-foreground uppercase">{text}</h3>
{/snippet}

{#snippet note(id: string)}
	{#if notes?.has(id)}
		<span class="text-sm font-bold text-primary">{notes.get(id)}</span>
	{/if}
{/snippet}

{#snippet chosenMark(id: string)}
	{#if id === selected}
		<Icon name="done" class="shrink-0 text-primary" label="Chosen" />
	{/if}
{/snippet}

<Sheet.Root bind:open>
	<Sheet.Content
		side="bottom"
		class="mx-auto flex max-w-xl flex-col gap-4 px-4 pt-6 pb-0 data-[side=bottom]:h-[92dvh]"
		onOpenAutoFocus={(e) => e.preventDefault()}
	>
		<Sheet.Header class="p-0 pr-12 text-left">
			<Sheet.Title class="font-display text-xl font-semibold">{title}</Sheet.Title>
			<Sheet.Description class="sr-only">
				Your household's exercises and the exercise library.
			</Sheet.Description>
		</Sheet.Header>
		<div class="flex flex-col gap-2">
			<Label for="exercise-search" class="sr-only">Search exercises</Label>
			<div class="relative">
				<Icon
					name="search"
					size={20}
					class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground"
				/>
				<Input
					id="exercise-search"
					type="search"
					placeholder="Search exercises"
					autocomplete="off"
					class="pl-10"
					bind:value={query}
				/>
			</div>
		</div>
		<div class="-mx-4 flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 pb-4">
			{#if all && query.trim() === ''}
				<button
					type="button"
					aria-current={selected === null ? 'true' : undefined}
					class={[
						'flex min-h-12 w-full items-center gap-3 rounded-2xl border px-4 py-3 text-left font-bold',
						selected === null ? 'border-primary bg-soft' : 'border-border bg-card'
					]}
					onclick={() => {
						open = false;
						all.onpick();
					}}
				>
					<span class="flex-1">{all.label}</span>
					{#if selected === null}
						<Icon name="done" class="shrink-0 text-primary" label="Chosen" />
					{/if}
				</button>
			{/if}
			{#if ownShown.length > 0}
				<section aria-labelledby="pick-own" class="flex flex-col gap-2">
					{@render heading('pick-own', "Your household's")}
					<ul class="flex flex-col gap-2">
						{#each ownShown as exercise (exercise.id)}
							<li>
								<button
									type="button"
									aria-current={exercise.id === selected ? 'true' : undefined}
									class={row(exercise.id === selected)}
									onclick={() => pick(exercise)}
								>
									<span class="flex min-w-0 flex-1 flex-col gap-1">
										<span class="font-bold">{exercise.title}</span>
										{#if exercise.notes}
											<span class="line-clamp-2 text-sm text-muted-foreground">
												{notesSummary(exercise.notes)}
											</span>
										{/if}
										{#if exercise.skillArea || exercise.archived}
											<span class="text-sm text-muted-foreground">
												{[
													exercise.skillArea ? skillAreaLabels[exercise.skillArea] : '',
													exercise.archived ? 'Archived' : ''
												]
													.filter(Boolean)
													.join(' · ')}
											</span>
										{/if}
										{@render note(exercise.id)}
									</span>
									{@render chosenMark(exercise.id)}
								</button>
							</li>
						{/each}
					</ul>
				</section>
			{/if}
			{#each groups as { area, exercises: inArea } (area)}
				<section aria-labelledby="pick-{area}" class="flex flex-col gap-2">
					{@render heading(`pick-${area}`, skillAreaLabels[area])}
					<ul class="flex flex-col gap-2">
						{#each inArea as exercise (exercise.id)}
							<li>
								<button
									type="button"
									aria-current={exercise.id === selected ? 'true' : undefined}
									class={row(exercise.id === selected)}
									onclick={() => pick(exercise)}
								>
									<span class="flex min-w-0 flex-1 flex-col gap-1">
										<span class="font-bold">{exercise.title}</span>
										<span class="line-clamp-2 text-sm text-muted-foreground">{exercise.goal}</span>
										{@render note(exercise.id)}
									</span>
									<span class="shrink-0 rounded-full bg-soft px-3 py-0.5 text-sm font-bold">
										{exercise.suggestedDurationMin} min
									</span>
									{@render chosenMark(exercise.id)}
								</button>
							</li>
						{/each}
					</ul>
				</section>
			{/each}
			{#if nothing}
				<p class="pt-6 text-center text-muted-foreground">No exercises match.</p>
			{/if}
			{#if addable}
				{#if nothing && query.trim() !== ''}
					<button
						type="button"
						aria-haspopup="dialog"
						class="flex min-h-12 w-full items-center gap-3 rounded-2xl border border-primary bg-soft px-4 py-3 text-left font-bold"
						onclick={() => add(query)}
					>
						<Icon name="add" class="shrink-0 text-primary" />
						<span class="min-w-0 flex-1 break-words">
							Add “{query.trim()}” as your own exercise
						</span>
					</button>
				{:else}
					<button
						type="button"
						aria-haspopup="dialog"
						class="flex min-h-12 w-full items-center gap-3 rounded-2xl border border-dashed border-border px-4 py-3 text-left font-bold"
						onclick={() => add('')}
					>
						<Icon name="add" class="shrink-0 text-primary" />
						<span class="flex-1">Add your own exercise</span>
					</button>
				{/if}
			{/if}
		</div>
	</Sheet.Content>
</Sheet.Root>

{#if addable}
	{#key addRound}
		<OwnExerciseSheet
			bind:open={addOpen}
			title={addTitle}
			library={exercises}
			{own}
			onsaved={(saved) => {
				query = '';
				onadded?.(saved);
				onpick(saved);
			}}
			onexisting={(existing) => {
				query = '';
				onpick(existing);
			}}
		/>
	{/key}
{/if}
