<script lang="ts">
	// A dog's starter plan on its profile (ui.md §4.5, architecture D54, FR-13), in two parts, one
	// on each tab. `exercises`, on Training: ideas, not a programme, with the household's puppy
	// school or trainer first. Up to three show, the rest folded under *More ideas*, each with why
	// it's suggested now, *Set a goal* (the goal sheet, to change before saving) and *Dismiss*.
	// `care`, on Care: prompts to ask the vet about, never a date: *Add to care* opens Add care task
	// with the kind and title filled in and the date left empty; shown only when there's one. Each
	// part folds what's dismissed from it under *Dismissed*, with *Suggest again*. An archived dog's
	// plan isn't shown.
	import { resolve } from '$app/paths';
	import { StarterPlan, type Dog } from '@toe-beans/contracts';
	import GoalSheet from '#lib/components/goals/GoalSheet.svelte';
	import Icon from '#lib/components/icon/Icon.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { createApiClient } from '#lib/api-client/index.js';

	interface Props {
		dog: Dog;
		/** Null when it couldn't be loaded. */
		plan: StarterPlan | null;
		/** Which part this is: the exercises (Training tab) or the care prompts (Care tab). */
		part: 'exercises' | 'care';
		/** After a goal is set, or a suggestion dismissed or brought back. */
		onfinished: (message: string | null) => void | Promise<void>;
	}

	let { dog, plan, part, onfinished }: Props = $props();

	const api = createApiClient((input, init) => fetch(input, init));
	/** Shown up front; more than this is a list to put off, not a start. */
	const SHOWN = 3;

	const shown = $derived(plan?.exercises.slice(0, SHOWN) ?? []);
	const more = $derived(plan?.exercises.slice(SHOWN) ?? []);
	const prefix = $derived(part === 'exercises' ? 'exercise:' : 'checkpoint:');
	const dismissed = $derived(plan?.dismissed.filter((d) => d.key.startsWith(prefix)) ?? []);
	/** The care part shows only when it has something; the exercises always, to say so. */
	const showing = $derived(
		!dog.archived &&
			(part === 'exercises' || plan === null || plan.checkpoints.length > 0 || dismissed.length > 0)
	);

	/** The suggestion being dismissed or brought back, and the one that failed. */
	let working = $state<string | null>(null);
	let failed = $state<{ key: string; message: string } | null>(null);

	async function change(key: string, dismiss: boolean, title: string) {
		working = key;
		failed = null;
		const result = await api.send(
			dismiss ? 'PUT' : 'DELETE',
			`/dogs/${dog.id}/starter-plan/dismissed/${encodeURIComponent(key)}`,
			{ schema: StarterPlan }
		);
		working = null;
		if (result.ok) {
			await onfinished(
				dismiss ? `Dismissed ${title}. It's under Dismissed if you change your mind.` : null
			);
			return;
		}
		const problem = result.error.kind === 'problem' ? result.error.problem : null;
		failed = {
			key,
			message:
				problem?.status === 400
					? (problem.detail ?? "That suggestion isn't offered any more.")
					: problem?.status === 401
						? "You've been signed out. Sign in again, then try again."
						: "Couldn't save — check your connection, then try again."
		};
	}

	let chosen = $state<{ id: string; title: string } | null>(null);
	let sheetOpen = $state(false);
	let round = $state(0);

	function setGoal(exercise: { id: string; title: string }) {
		chosen = exercise;
		round++;
		sheetOpen = true;
	}

	const careHref = (c: StarterPlan['checkpoints'][number]) =>
		`${resolve('/(app)/care/new')}?${new URLSearchParams({ dog: dog.id, category: c.category, title: c.title })}`;

	const actionClass = 'h-auto min-h-12 py-2 text-left whitespace-normal';
	const badge = 'rounded-full px-3 py-1 text-sm font-bold';
</script>

{#snippet failure(key: string)}
	{#if failed?.key === key}
		<p role="alert" class="text-sm">{failed.message}</p>
	{/if}
{/snippet}

{#snippet dismissButton(key: string, title: string)}
	<Button
		variant="ghost"
		class={actionClass}
		disabled={working === key}
		aria-label="Dismiss {title}"
		onclick={() => change(key, true, title)}
	>
		<Icon name={working === key ? 'saving' : 'close'} />
		Dismiss
	</Button>
{/snippet}

{#snippet exerciseCard(e: StarterPlan['exercises'][number])}
	<li class="flex flex-col gap-2 rounded-2xl border border-border px-4 py-3">
		<a
			href={resolve('/(app)/library/[id]', { id: e.id })}
			class="font-bold break-words text-primary underline"
		>
			{e.title}
		</a>
		<p>{e.why}</p>
		{#if e.early || e.draft}
			<ul class="flex flex-wrap gap-2" aria-label="About this suggestion">
				{#if e.early}<li class="{badge} bg-soft text-primary">Best started young</li>{/if}
				{#if e.draft}
					<li class="{badge} border border-border text-muted-foreground">
						Draft: not yet reviewed
					</li>
				{/if}
			</ul>
		{/if}
		{@render failure(e.key)}
		<div class="flex flex-wrap gap-2">
			<Button
				variant="outline"
				class={actionClass}
				aria-haspopup="dialog"
				onclick={() => setGoal(e)}
			>
				<Icon name="goal" />
				Set a goal
			</Button>
			{@render dismissButton(e.key, e.title)}
		</div>
	</li>
{/snippet}

{#snippet dismissedList()}
	{#if dismissed.length > 0}
		<details class="group">
			<summary class="flex min-h-12 cursor-pointer items-center gap-1 font-bold">
				Dismissed ({dismissed.length})
				<Icon name="expand" size={20} class="transition-transform group-open:rotate-180" />
			</summary>
			<ul class="flex flex-col gap-2 pt-1" aria-label="Dismissed">
				{#each dismissed as d (d.key)}
					<li class="flex flex-col gap-1">
						<div class="flex items-center gap-2">
							<span class="min-w-0 flex-1 break-words">{d.title}</span>
							<Button
								variant="ghost"
								class={actionClass}
								disabled={working === d.key}
								aria-label="Suggest {d.title} again"
								onclick={() => change(d.key, false, d.title)}
							>
								<Icon name={working === d.key ? 'saving' : 'restore'} />
								Suggest again
							</Button>
						</div>
						{@render failure(d.key)}
					</li>
				{/each}
			</ul>
		</details>
	{/if}
{/snippet}

{#if showing && part === 'exercises'}
	<section aria-labelledby="starter-plan-heading" class="flex flex-col gap-3">
		<h2 id="starter-plan-heading" class="font-display text-lg font-semibold">
			Ideas to start with
		</h2>
		{#if plan === null}
			<p role="alert" class="text-muted-foreground">
				Couldn't load the ideas — check your connection, then reload.
			</p>
		{:else}
			<p class="text-muted-foreground">
				Suggestions for {dog.name}'s age, not a programme. If your puppy school or trainer has a
				plan, follow theirs.
			</p>
			{#if plan.ageWeeks === undefined}
				<p class="text-muted-foreground">
					<a
						href={resolve('/(app)/dogs/[id]/edit', { id: dog.id })}
						class="font-bold text-primary underline"
					>
						Add {dog.name}'s birth date
					</a> to fit these to their age.
				</p>
			{/if}
			{#if plan.exercises.length === 0}
				<p class="text-muted-foreground">Nothing new to suggest right now.</p>
			{:else}
				<ul class="flex flex-col gap-2" aria-label="Exercises to try">
					{#each shown as e (e.key)}{@render exerciseCard(e)}{/each}
				</ul>
				{#if more.length > 0}
					<details class="group">
						<summary class="flex min-h-12 cursor-pointer items-center gap-1 font-bold">
							More ideas ({more.length})
							<Icon name="expand" size={20} class="transition-transform group-open:rotate-180" />
						</summary>
						<ul class="flex flex-col gap-2 pt-1" aria-label="More exercises to try">
							{#each more as e (e.key)}{@render exerciseCard(e)}{/each}
						</ul>
					</details>
				{/if}
			{/if}
			{@render dismissedList()}
		{/if}
	</section>
{:else if showing}
	<section aria-labelledby="vet-prompts-heading" class="flex flex-col gap-3">
		<h2 id="vet-prompts-heading" class="font-display text-lg font-semibold">
			To ask your vet about
		</h2>
		{#if plan === null}
			<p role="alert" class="text-muted-foreground">
				Couldn't load the care ideas — check your connection, then reload.
			</p>
		{:else}
			<p class="text-muted-foreground">Ideas, not dates: your vet sets the schedule.</p>
			{#if plan.checkpoints.length > 0}
				<ul class="flex flex-col gap-2" aria-label="To ask your vet about">
					{#each plan.checkpoints as c (c.key)}
						<li class="flex flex-col gap-2 rounded-2xl border border-border px-4 py-3">
							<span class="font-bold break-words">{c.title}</span>
							<p>{c.text}</p>
							{#if c.draft}
								<span class="{badge} self-start border border-border text-muted-foreground">
									Draft: not yet reviewed
								</span>
							{/if}
							{@render failure(c.key)}
							<div class="flex flex-wrap gap-2">
								<Button href={careHref(c)} variant="outline" class={actionClass}>
									<Icon name="care" />
									Add to care
								</Button>
								{@render dismissButton(c.key, c.title)}
							</div>
						</li>
					{/each}
				</ul>
			{/if}
			{@render dismissedList()}
		{/if}
	</section>
{/if}

{#if !dog.archived}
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
{/if}
