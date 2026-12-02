<script lang="ts">
	// A training goal's page (ui.md §4.5, D52, FR-11): the stage as three steps, where, and
	// *Update*; then the dog's latest practice of the exercise as rows with their notes (D53), a
	// guide and never a score (FR-14), and the goal's history, newest first. The overflow ends it
	// (*Achieved* once reliable, *Set aside*) or deletes it, confirmed; an ended goal has *Work on it
	// again*. An archived dog's or exercise's goal says so and has no actions.
	import { goto, invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { closeSheets } from '#lib/navigation/sheets.js';
	import { Goal } from '@toe-beans/contracts';
	import GoalSheet from '#lib/components/goals/GoalSheet.svelte';
	import Icon from '#lib/components/icon/Icon.svelte';
	import BackLink from '#lib/components/shell/BackLink.svelte';
	import PageHeader from '#lib/components/shell/PageHeader.svelte';
	import Snackbar from '#lib/components/shell/Snackbar.svelte';
	import OutcomeBadge from '#lib/components/training-log/OutcomeBadge.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Sheet from '#lib/components/ui/sheet/index.js';
	import { createApiClient, problemStatus } from '#lib/api-client/index.js';
	import { GOAL_STAGES, dayOf, historyText, stageLabels } from '#lib/goals/labels.js';
	import { dayName, formatDate, todayIn } from '#lib/planner/dates.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const api = createApiClient((input, init) => fetch(input, init));
	const timeZone = $derived(data.household.timeZone);
	const today = $derived(todayIn(timeZone));
	const day = (iso: string) => formatDate(dayOf(iso, timeZone), undefined, undefined, today);

	const title = $derived(
		data.goal ? `${data.goal.dog.name} · ${data.goal.exercise.title ?? 'Exercise'}` : 'Goal'
	);
	const frozen = $derived(
		data.goal?.dog.archived
			? `${data.goal.dog.name} is archived, so this goal can be read but not changed.`
			: data.goal?.exercise.archived
				? `${data.goal.exercise.title} is archived, so this goal can be read but not changed. Bring the exercise back to work on it.`
				: null
	);

	let notice = $state<string | null>(null);
	let snack = $state<string | null>(null);
	let updateOpen = $state(false);
	let round = $state(0);
	let menuOpen = $state(false);
	let confirming = $state(false);
	let status = $state<'idle' | 'working' | 'failed'>('idle');

	function openUpdate() {
		round++;
		updateOpen = true;
	}

	function openMenu() {
		confirming = false;
		status = 'idle';
		menuOpen = true;
	}

	/** A change made elsewhere meanwhile: nothing saved, the latest shown, and why. */
	async function conflicted() {
		menuOpen = false;
		status = 'idle';
		notice = 'Someone changed this goal a moment ago, so nothing was saved. This is the latest.';
		await invalidateAll();
	}

	async function end(ended: 'achieved' | 'set_aside' | null) {
		const goal = data.goal;
		if (!goal) return;
		status = 'working';
		const result = await api.send('PATCH', `/goals/${goal.id}`, {
			body: { ended },
			ifMatch: goal.etag,
			schema: Goal
		});
		if (result.ok) {
			menuOpen = false;
			status = 'idle';
			notice = null;
			snack =
				ended === 'achieved'
					? `Achieved: ${goal.exercise.title}. Well done, ${goal.dog.name}!`
					: ended === 'set_aside'
						? 'Set aside. Work on it again whenever you like.'
						: 'Back to work on.';
			await invalidateAll();
			return;
		}
		if (problemStatus(result.error) === 412) return conflicted();
		status = 'failed';
	}

	async function remove() {
		const goal = data.goal;
		if (!goal) return;
		status = 'working';
		const result = await api.send('DELETE', `/goals/${goal.id}`, { ifMatch: goal.etag });
		const code = result.ok ? 204 : problemStatus(result.error);
		if (code === 204 || code === 404) {
			menuOpen = false;
			// The menu's entry goes first, so the dog's page replaces the deleted goal's.
			await closeSheets();
			await goto(resolve('/(app)/dogs/[id]', { id: goal.dog.id }), { replaceState: true });
			return;
		}
		if (code === 412) return conflicted();
		status = 'failed';
	}
</script>

<svelte:head><title>{title} · Toe Beans</title></svelte:head>

<PageHeader {title}>
	<div class="flex items-center justify-between">
		<BackLink
			href={data.goal
				? resolve('/(app)/dogs/[id]', { id: data.goal.dog.id })
				: resolve('/(app)/dogs')}
			label={data.goal?.dog.name ?? 'Dogs'}
		/>
		{#if data.goal && !frozen}
			<Button
				variant="ghost"
				size="icon"
				aria-label="More for this goal"
				aria-haspopup="dialog"
				onclick={openMenu}
			>
				<Icon name="overflow" />
			</Button>
		{/if}
	</div>
</PageHeader>

<div class="flex flex-col gap-6 px-4 pt-2 pb-6">
	<p aria-live="polite" class="text-sm text-muted-foreground empty:hidden">{notice ?? ''}</p>

	{#if !data.goal}
		<p role="alert" class="rounded-2xl border border-border bg-soft px-4 py-3">
			Couldn't load this goal — check your connection, then reload.
		</p>
	{:else}
		{@const goal = data.goal}
		{#if frozen}
			<p class="rounded-2xl border border-border bg-soft px-4 py-3">{frozen}</p>
		{/if}
		{#if goal.ended}
			<p
				class="flex items-center gap-2 rounded-2xl border border-border bg-soft px-4 py-3 font-bold"
			>
				<Icon name={goal.ended.as === 'achieved' ? 'goal-achieved' : 'goal-set-aside'} />
				{goal.ended.as === 'achieved' ? 'Achieved' : 'Set aside'}, {day(goal.ended.at)}
			</p>
		{/if}

		<section aria-labelledby="stage-heading" class="flex flex-col gap-3">
			<h2 id="stage-heading" class="sr-only">How far along</h2>
			<ol class="grid grid-cols-3 gap-2" aria-label="How far along">
				{#each GOAL_STAGES as stage (stage)}
					{@const reached = stageLabels[stage].step <= stageLabels[goal.stage].step}
					<li
						aria-current={stage === goal.stage ? 'step' : undefined}
						class={[
							'flex flex-col items-center gap-1 rounded-2xl border px-2 py-2 text-center text-sm font-bold',
							stage === goal.stage
								? 'border-primary bg-primary text-primary-foreground'
								: reached
									? 'border-primary text-primary'
									: 'border-border text-muted-foreground'
						]}
					>
						{stageLabels[stage].label}
					</li>
				{/each}
			</ol>
			<p class="text-muted-foreground">{stageLabels[goal.stage].hint}.</p>
			{#if goal.context}
				<p class="font-bold break-words">{goal.context}</p>
			{/if}
			{#if !frozen}
				{#if goal.ended}
					<Button class="self-start" disabled={status === 'working'} onclick={() => end(null)}>
						<Icon name="restore" />
						Work on it again
					</Button>
					{#if status === 'failed'}
						<p role="alert">Couldn't save — check your connection.</p>
					{/if}
				{:else}
					<Button class="self-start" aria-haspopup="dialog" onclick={openUpdate}>
						<Icon name="edit" />
						Update
					</Button>
				{/if}
			{/if}
		</section>

		<section aria-labelledby="practice-heading" class="flex flex-col gap-3">
			<h2 id="practice-heading" class="font-display text-lg font-semibold">Recent practice</h2>
			{#if goal.recent.length === 0}
				<p class="text-muted-foreground">No practice logged yet.</p>
			{:else}
				<p class="text-sm text-muted-foreground">
					Last practised {dayName(
						dayOf(goal.recent[0]!.practisedAt, timeZone),
						today
					).toLowerCase()}
				</p>
				<ul class="flex flex-col gap-2" aria-label="Recent practice">
					{#each goal.recent as log (log.id)}
						<li>
							<a
								href={resolve('/(app)/logs/[id]', { id: log.id })}
								class="flex min-h-12 items-center justify-between gap-3 rounded-2xl border border-border px-4 py-2"
							>
								<span class="flex min-w-0 flex-col">
									<span class="font-bold">{dayName(dayOf(log.practisedAt, timeZone), today)}</span>
									<span class="text-sm text-muted-foreground">by {log.by}</span>
									{#if log.notes}
										<span class="line-clamp-2 break-words whitespace-pre-line">{log.notes}</span>
									{/if}
								</span>
								<OutcomeBadge outcome={log.outcome} short />
							</a>
						</li>
					{/each}
				</ul>
				<a
					href="{resolve('/(app)/history')}?exercise={encodeURIComponent(goal.exercise.id)}"
					class="flex min-h-12 items-center gap-1 self-start font-bold text-primary"
				>
					See all in History
					<Icon name="forward" size={20} />
				</a>
			{/if}
		</section>

		<section aria-labelledby="history-heading" class="flex flex-col gap-3">
			<h2 id="history-heading" class="font-display text-lg font-semibold">History</h2>
			<ol class="flex flex-col gap-2">
				{#each goal.history as entry, i (i)}
					<li class="flex flex-col border-l-2 border-border pl-3">
						<span class="font-bold break-words">{historyText(entry, goal.history[i + 1])}</span>
						<span class="text-sm text-muted-foreground">{day(entry.at)} · by {entry.by}</span>
					</li>
				{/each}
			</ol>
		</section>

		{#if goal.exercise.title}
			<a
				href={resolve('/(app)/library/[id]', { id: goal.exercise.id })}
				class="flex min-h-12 items-center gap-1 self-start font-bold text-primary"
			>
				<Icon name="library" size={20} />
				{goal.exercise.title}
			</a>
		{/if}

		{#key round}
			<GoalSheet
				bind:open={updateOpen}
				{goal}
				dog={goal.dog}
				exercise={{ id: goal.exercise.id, title: goal.exercise.title ?? 'Exercise' }}
				onfinished={async (message) => {
					notice = null;
					// Saved is said once the page shows it, so Update reopens on the saved goal.
					await invalidateAll();
					snack = message;
				}}
			/>
		{/key}

		<Sheet.Root bind:open={menuOpen}>
			<Sheet.Content side="bottom" class="mx-auto max-w-xl px-4 pt-6 pb-4">
				{#if confirming}
					<Sheet.Header class="p-0 pr-12 text-left">
						<Sheet.Title class="font-display text-xl font-semibold">
							Delete {goal.dog.name}'s goal for {goal.exercise.title}?
						</Sheet.Title>
						<Sheet.Description class="text-base">
							Its history goes too. Logged practice stays in History.
						</Sheet.Description>
					</Sheet.Header>
					{#if status === 'failed'}
						<p role="alert" class="rounded-2xl border border-border bg-soft px-4 py-3 text-base">
							Couldn't delete — check your connection.
						</p>
					{/if}
					<Button
						variant="destructive"
						class="w-full"
						disabled={status === 'working'}
						onclick={remove}
					>
						{#if status === 'working'}
							<Icon name="saving" class="animate-spin" />
							Deleting…
						{:else if status === 'failed'}
							Retry
						{:else}
							Delete goal
						{/if}
					</Button>
				{:else}
					<Sheet.Header class="p-0 pr-12 text-left">
						<Sheet.Title class="font-display text-xl font-semibold">{title}</Sheet.Title>
						<Sheet.Description class="sr-only">Actions for this goal</Sheet.Description>
					</Sheet.Header>
					{#if status === 'failed'}
						<p role="alert" class="rounded-2xl border border-border bg-soft px-4 py-3 text-base">
							Couldn't save — check your connection.
						</p>
					{/if}
					{#if !goal.ended}
						{#if goal.stage === 'reliable'}
							<Button
								variant="ghost"
								class="w-full justify-start"
								disabled={status === 'working'}
								onclick={() => end('achieved')}
							>
								<Icon name="goal-achieved" />
								Achieved
							</Button>
						{/if}
						<Button
							variant="ghost"
							class="w-full justify-start"
							disabled={status === 'working'}
							onclick={() => end('set_aside')}
						>
							<Icon name="goal-set-aside" />
							Set aside
						</Button>
					{/if}
					<Button
						variant="ghost"
						class="w-full justify-start text-destructive"
						onclick={() => {
							status = 'idle';
							confirming = true;
						}}
					>
						<Icon name="delete" />
						Delete this goal
					</Button>
				{/if}
			</Sheet.Content>
		</Sheet.Root>
	{/if}
</div>

<Snackbar bind:message={snack} />
