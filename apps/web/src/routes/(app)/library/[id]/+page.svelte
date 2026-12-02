<script lang="ts">
	// One exercise (ui.md §4.6, FR-03): goal, setup, steps, duration, success criteria, *If your
	// puppy struggles* (anchored, so the Quick log's stressed tip can link to it, §4.3), safety
	// notes and further reading. One of the household's own (architecture D49) shows what the
	// household wrote, marked as theirs rather than reviewed content (NFR-14), with who added and
	// last changed it, *Edit*, and *Delete* or, once used, *Archive*. *Progress* shows each current
	// dog's goal for it (D52). Schedule and Log practice (the quick log, ad hoc, §4.2) sit at the
	// bottom, unless it's archived.
	import { onMount } from 'svelte';
	import { goto, invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { closeSheets } from '#lib/navigation/sheets.js';
	import { OwnExercise, type SessionLog } from '@toe-beans/contracts';
	import OwnExerciseRemoveSheet from '#lib/components/exercises/OwnExerciseRemoveSheet.svelte';
	import OwnExerciseSheet from '#lib/components/exercises/OwnExerciseSheet.svelte';
	import ExerciseProgress from '#lib/components/goals/ExerciseProgress.svelte';
	import { createApiClient, problemStatus } from '#lib/api-client/index.js';
	import { editedWhen } from '#lib/cues/edited.js';
	import { Button, buttonVariants } from '#lib/components/ui/button/index.js';
	import Icon from '#lib/components/icon/Icon.svelte';
	import Notes from '#lib/components/notes/Notes.svelte';
	import BackLink from '#lib/components/shell/BackLink.svelte';
	import PageHeader from '#lib/components/shell/PageHeader.svelte';
	import QuickLogSheet from '#lib/components/training-log/QuickLogSheet.svelte';
	import { getActiveDog } from '#lib/dogs/active-dog.svelte.js';
	import { paragraphs, skillAreaLabels } from '#lib/exercises/skill-areas.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const active = getActiveDog();
	const currentDogs = $derived((data.dogs ?? []).filter((d) => !d.archived));
	let logOpen = $state(false);
	let logRound = $state(0);
	let logged = $state<SessionLog | null>(null);

	function openLog() {
		logRound++;
		logOpen = true;
	}

	const api = createApiClient((input, init) => fetch(input, init));
	const own = $derived(data.exercise && 'own' in data.exercise ? data.exercise : null);
	const library = $derived(data.exercise && !('own' in data.exercise) ? data.exercise : null);
	const canPractise = $derived(!own?.archived);

	// The time is worded on the device, which knows the clock and locale; the server can't.
	let now = $state<Date | null>(null);
	onMount(() => {
		now = new Date();
		const timer = setInterval(() => (now = new Date()), 60_000);
		return () => clearInterval(timer);
	});

	let editOpen = $state(false);
	let removeOpen = $state(false);
	/** Remounts the sheets, so each opening starts from the latest version. */
	let sheetRound = $state(0);
	let notice = $state<string | null>(null);
	let restoring = $state<'idle' | 'busy' | 'failed' | 'stale'>('idle');

	function openSheet(which: 'edit' | 'remove') {
		sheetRound++;
		notice = null;
		if (which === 'edit') editOpen = true;
		else removeOpen = true;
	}

	async function changed(message: string) {
		notice = message;
		await invalidateAll();
	}

	async function bringBack(exercise: OwnExercise) {
		if (restoring === 'busy') return;
		restoring = 'busy';
		const result = await api.send('PATCH', `/exercises/${exercise.id}`, {
			body: { archived: false },
			ifMatch: exercise.etag,
			schema: OwnExercise
		});
		if (result.ok) {
			restoring = 'idle';
			await changed(`Brought back “${result.data.title}”.`);
			return;
		}
		restoring = problemStatus(result.error) === 412 ? 'stale' : 'failed';
		if (restoring === 'stale') await invalidateAll();
	}
</script>

<svelte:head><title>{data.exercise?.title ?? 'Exercise'} · Toe Beans</title></svelte:head>

{#snippet actions(id: string)}
	<!-- Flush on the bottom bar: its height (BottomNav) plus its 1 px border, so nothing scrolls
	     past in a gap between them. -->
	<div
		class="sticky bottom-[calc(min(4rem,88px)+1px+env(safe-area-inset-bottom))] -mx-4 bg-background px-4 py-3"
	>
		<!-- The query names the exercise; the route is resolved. -->
		<!-- eslint-disable svelte/no-navigation-without-resolve -->
		<!-- At large text the labels wrap rather than push the page wide (ui.md §7). -->
		<div class={['grid gap-3', currentDogs.length > 0 && 'grid-cols-2']}>
			<a
				href={`${resolve('/(app)/plan/new')}?exercise=${encodeURIComponent(id)}`}
				class={buttonVariants({
					variant: currentDogs.length > 0 ? 'outline' : 'default',
					class: 'h-auto min-h-12 w-full min-w-0 py-2 whitespace-normal'
				})}
			>
				<Icon name="schedule" />
				Schedule
			</a>
			{#if currentDogs.length > 0}
				<Button
					class="h-auto min-h-12 w-full min-w-0 py-2 whitespace-normal"
					aria-haspopup="dialog"
					onclick={openLog}
				>
					<Icon name="log" />
					Log practice
				</Button>
			{/if}
		</div>
		<!-- eslint-enable svelte/no-navigation-without-resolve -->
	</div>
{/snippet}

{#snippet text(value: string)}
	{#each paragraphs(value) as paragraph, i (i)}
		<p>{paragraph}</p>
	{/each}
{/snippet}

<PageHeader title={data.exercise?.title ?? 'Exercise'}>
	<BackLink href={resolve('/(app)/library')} label="Library" />
</PageHeader>

<div class="flex flex-col gap-6 px-4 pt-2 pb-8">
	{#if !data.exercise}
		<p role="alert" class="rounded-2xl border border-border bg-soft px-4 py-3">
			Couldn't load this exercise — check your connection, then reload.
		</p>
	{:else if own}
		<div aria-live="polite" class="empty:hidden">
			{#if notice}
				<p class="rounded-2xl bg-soft px-4 py-3">{notice}</p>
			{/if}
			{#if logged}
				<p class="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-soft px-4 py-3">
					<span>
						Logged {own.title}{logged.dogId
							? ` for ${data.dogs?.find((d) => d.id === logged?.dogId)?.name ?? 'your dog'}`
							: ''}.
					</span>
					<a
						href={resolve('/(app)/logs/[id]', { id: logged.id })}
						class="flex min-h-12 items-center font-bold text-primary underline"
					>
						See the log
					</a>
				</p>
			{/if}
		</div>
		{#if own.archived}
			<div class="flex flex-col gap-3 rounded-2xl border border-border bg-soft px-4 py-3">
				<p>This exercise is archived. History, Today and plans still name it.</p>
				{#if restoring === 'failed'}
					<p role="alert">Couldn't bring it back — check your connection.</p>
				{:else if restoring === 'stale'}
					<p role="alert">Someone changed it a moment ago. This is the latest; try again.</p>
				{/if}
				<Button
					variant="outline"
					class="self-start"
					disabled={restoring === 'busy'}
					onclick={() => bringBack(own)}
				>
					<Icon
						name={restoring === 'busy' ? 'saving' : 'unarchive'}
						class={restoring === 'busy' ? 'animate-spin' : ''}
					/>
					Bring it back
				</Button>
			</div>
		{/if}
		<ul class="flex flex-wrap gap-2 text-sm font-bold" aria-label="About this exercise">
			{#if own.skillArea}
				<li class="rounded-full bg-soft px-3 py-1 text-primary">
					{skillAreaLabels[own.skillArea]}
				</li>
			{/if}
			<li class="rounded-full border border-border px-3 py-1">Your household's exercise</li>
		</ul>
		<p class="text-muted-foreground">Added by your household, not from the reviewed library.</p>

		<ExerciseProgress exercise={own} dogs={currentDogs} goals={data.goals} onfinished={changed} />

		{#if own.notes}
			<section aria-labelledby="how" class="flex flex-col gap-1">
				<h2 id="how" class="text-lg font-extrabold">How you do it</h2>
				<Notes source={own.notes} />
			</section>
		{/if}

		<p class="text-sm text-muted-foreground">
			Added by {own.createdBy}{#if own.updatedAt !== own.createdAt}
				· Last edited by {own.updatedBy}{#if now}, <time datetime={own.updatedAt}>
						{editedWhen(own.updatedAt, now, data.household.timeZone)}
					</time>{/if}{/if}
		</p>

		<div class="flex flex-wrap gap-2">
			<Button variant="outline" aria-haspopup="dialog" onclick={() => openSheet('edit')}>
				<Icon name="edit" />
				Edit
			</Button>
			{#if !own.archived}
				<Button
					variant="ghost"
					class={own.usage.used ? '' : 'text-destructive'}
					aria-haspopup="dialog"
					onclick={() => openSheet('remove')}
				>
					<Icon name={own.usage.used ? 'archive' : 'delete'} />
					{own.usage.used ? 'Archive…' : 'Delete this exercise'}
				</Button>
			{/if}
		</div>
		{#if canPractise}
			{@render actions(own.id)}
		{/if}
	{:else if library}
		{@const exercise = library}
		<div aria-live="polite" class="empty:hidden">
			{#if notice}
				<p class="rounded-2xl bg-soft px-4 py-3">{notice}</p>
			{/if}
			{#if logged}
				<p class="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-soft px-4 py-3">
					<span>
						Logged {exercise.title}{logged.dogId
							? ` for ${data.dogs?.find((d) => d.id === logged?.dogId)?.name ?? 'your dog'}`
							: ''}.
					</span>
					<a
						href={resolve('/(app)/logs/[id]', { id: logged.id })}
						class="flex min-h-12 items-center font-bold text-primary underline"
					>
						See the log
					</a>
				</p>
			{/if}
		</div>
		<ul class="flex flex-wrap gap-2 text-sm font-bold" aria-label="About this exercise">
			<li class="rounded-full bg-soft px-3 py-1 text-primary">
				{skillAreaLabels[exercise.skillArea]}
			</li>
			<li class="flex items-center gap-1 rounded-full bg-soft px-3 py-1">
				<Icon name="duration" size={16} />
				{exercise.suggestedDurationMin} min
			</li>
			{#if exercise.draft}
				<li class="rounded-full border border-border px-3 py-1 text-muted-foreground">
					Draft: not yet reviewed
				</li>
			{/if}
		</ul>

		<ExerciseProgress {exercise} dogs={currentDogs} goals={data.goals} onfinished={changed} />

		<section aria-labelledby="goal" class="flex flex-col gap-1">
			<h2 id="goal" class="text-lg font-extrabold">Goal</h2>
			{@render text(exercise.goal)}
		</section>

		<section aria-labelledby="setup" class="flex flex-col gap-1">
			<h2 id="setup" class="text-lg font-extrabold">Setup</h2>
			{@render text(exercise.setup)}
		</section>

		<section aria-labelledby="steps" class="flex flex-col gap-2">
			<h2 id="steps" class="text-lg font-extrabold">Steps</h2>
			<ol class="flex flex-col gap-3">
				{#each exercise.steps as step, i (i)}
					<li class="flex gap-3">
						<span
							aria-hidden="true"
							class="flex size-7 flex-none items-center justify-center rounded-full bg-primary text-sm font-extrabold text-primary-foreground"
						>
							{i + 1}
						</span>
						<span class="flex min-w-0 flex-col gap-2 pt-0.5">{@render text(step)}</span>
					</li>
				{/each}
			</ol>
		</section>

		<section aria-labelledby="success" class="flex flex-col gap-1">
			<h2 id="success" class="text-lg font-extrabold">You're ready to move on when</h2>
			{@render text(exercise.successCriteria)}
		</section>

		<section
			id="if-struggling"
			aria-labelledby="struggling"
			class="flex scroll-mt-4 flex-col gap-2 rounded-2xl bg-soft px-4 py-3"
		>
			<h2 id="struggling" class="flex items-center gap-2 text-lg font-extrabold">
				<Icon name="struggling" class="text-primary" />
				If your puppy struggles
			</h2>
			{@render text(exercise.ifStruggling)}
		</section>

		{#if exercise.safetyNotes}
			<section
				aria-labelledby="safety"
				class="flex flex-col gap-2 rounded-2xl border border-border px-4 py-3"
			>
				<h2 id="safety" class="flex items-center gap-2 text-lg font-extrabold">
					<Icon name="alert" class="text-warn" />
					Safety
				</h2>
				{@render text(exercise.safetyNotes)}
			</section>
		{/if}

		<section aria-labelledby="reading" class="flex flex-col gap-1">
			<h2 id="reading" class="text-lg font-extrabold">Further reading</h2>
			<ul class="flex flex-col">
				{#each exercise.sources as source (source.url)}
					<li>
						<!-- An external page, so there's no route to resolve. -->
						<!-- eslint-disable svelte/no-navigation-without-resolve -->
						<a
							href={source.url}
							target="_blank"
							rel="noopener noreferrer"
							class="flex min-h-12 items-center gap-3 py-2 font-bold text-primary"
						>
							<Icon name={source.kind} />
							<span class="flex min-w-0 flex-1 flex-col">
								<span>{source.title}</span>
								<span class="text-sm font-normal text-muted-foreground">
									{source.kind === 'video' ? 'Video' : 'Article'} · {new URL(
										source.url
									).hostname.replace(/^www\./, '')}
								</span>
							</span>
							<Icon name="external" label="opens in a new tab" />
						</a>
						<!-- eslint-enable svelte/no-navigation-without-resolve -->
					</li>
				{/each}
			</ul>
		</section>
		{@render actions(exercise.id)}
	{/if}
</div>

{#if data.exercise && data.dogs && currentDogs.length > 0}
	{#key logRound}
		<QuickLogSheet
			bind:open={logOpen}
			target={{
				kind: 'exercise',
				exercise: own
					? { id: own.id, title: own.title, own: true }
					: {
							id: data.exercise.id,
							title: data.exercise.title,
							minutes: library?.suggestedDurationMin
						}
			}}
			dogs={data.dogs}
			dogId={active.among(currentDogs)?.id}
			timeZone={data.household.timeZone}
			onfinished={(log) => {
				logged = log;
			}}
		/>
	{/key}
{/if}

{#if own}
	{#key sheetRound}
		<OwnExerciseSheet
			bind:open={editOpen}
			exercise={own}
			library={data.library}
			own={data.own}
			onsaved={(_, message) => changed(message)}
		/>
		<OwnExerciseRemoveSheet
			bind:open={removeOpen}
			exercise={own}
			onfinished={async (outcome, message) => {
				if (outcome === 'deleted') {
					await closeSheets();
					await goto(resolve('/(app)/library'));
					return;
				}
				await changed(message);
			}}
			onstale={() => invalidateAll()}
		/>
	{/key}
{/if}
