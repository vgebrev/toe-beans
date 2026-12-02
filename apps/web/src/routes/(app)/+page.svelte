<script lang="ts">
	// Today (ui.md §4.1, FR-06): what to do today, for the switcher's dog or all of them. Overdue
	// (today's and yesterday's still planned), Planned by time, Done (every practice logged today,
	// with how it went and who practised, and care tasks marked done today), Skipped collapsed
	// (with care tasks cancelled today), and Coming up: care tasks overdue or due within a week
	// (architecture D30). What's ahead runs soonest first and what's past newest first, and each
	// section's button turns its own round (§5.1, P1-I). A planned card opens the session;
	// *Log* opens the quick log (§4.2) straight away. There are no live updates (NFR-13): the app
	// shell fetches the day again whenever the app comes back to the front, so it's never a
	// morning stale.
	import { invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { CareTask, Dog, PlannedSession, SessionLog } from '@toe-beans/contracts';
	import { sectionOrder } from '#lib/client/list-order.svelte.js';
	import CareCard from '#lib/components/care/CareCard.svelte';
	import Icon from '#lib/components/icon/Icon.svelte';
	import RemindersBanner from '#lib/components/push/RemindersBanner.svelte';
	import SortButton from '#lib/components/list/SortButton.svelte';
	import SessionCard from '#lib/components/planner/SessionCard.svelte';
	import AddMenu from '#lib/components/shell/AddMenu.svelte';
	import EmptyState from '#lib/components/shell/EmptyState.svelte';
	import InstallBanner from '#lib/components/shell/InstallBanner.svelte';
	import PageHeader from '#lib/components/shell/PageHeader.svelte';
	import LogCard from '#lib/components/training-log/LogCard.svelte';
	import QuickLogSheet from '#lib/components/training-log/QuickLogSheet.svelte';
	import { Button, buttonVariants } from '#lib/components/ui/button/index.js';
	import { getActiveDog } from '#lib/dogs/active-dog.svelte.js';
	import { dayName, formatDate } from '#lib/planner/dates.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const active = getActiveDog();
	const dogs = $derived(data.dogs ?? []);
	// Null means the list didn't load, which isn't the same as having no dogs.
	const noDogs = $derived(data.dogs !== null && !data.dogs.some((d) => !d.archived));
	const selectedDog = $derived(active.among(dogs.filter((d) => !d.archived)));
	const dogOf = (dogId: string): Dog | undefined => dogs.find((d) => d.id === dogId);
	const mine = <T extends { dogId: string }>(list: readonly T[]): T[] =>
		list.filter((item) => !selectedDog || item.dogId === selectedDog.id);

	const order = {
		overdue: sectionOrder('today-overdue', 'ahead'),
		planned: sectionOrder('today-planned', 'ahead'),
		done: sectionOrder('today-done', 'past'),
		skipped: sectionOrder('today-skipped', 'past'),
		comingUp: sectionOrder('today-coming-up', 'ahead')
	};
	const scheduled = (s: PlannedSession) => Date.parse(s.scheduledAt);
	// A care task settled today was last changed then: the list leaves out its history.
	const settled = (t: CareTask) => Date.parse(t.updatedAt);
	const due = (t: CareTask) => `${t.dueDate} ${t.dueTime ?? ''}`;

	const day = $derived(data.today);
	const overdue = $derived(order.overdue.sort(mine(day?.overdue ?? []), scheduled));
	const planned = $derived(order.planned.sort(mine(day?.planned ?? []), scheduled));
	const comingUp = $derived(order.comingUp.sort(mine(day?.comingUp ?? []), due));
	type Done = { log: SessionLog; task?: never } | { task: CareTask; log?: never };
	const done = $derived(
		order.done.sort<Done>(
			[
				...mine(day?.done ?? []).map((log) => ({ log })),
				...mine(day?.careDone ?? []).map((task) => ({ task }))
			],
			(d) => (d.log ? Date.parse(d.log.practisedAt) : settled(d.task!))
		)
	);
	type Skipped = { session: PlannedSession; task?: never } | { task: CareTask; session?: never };
	const skipped = $derived(
		order.skipped.sort<Skipped>(
			[
				...mine(day?.skipped ?? []).map((session) => ({ session })),
				...mine(day?.careCancelled ?? []).map((task) => ({ task }))
			],
			(s) => (s.session ? scheduled(s.session) : settled(s.task!))
		)
	);
	const training = $derived(
		overdue.length + planned.length + mine(day?.done ?? []).length + mine(day?.skipped ?? []).length
	);

	// In the device's locale (ui.md §5.4), which the server can't know, so it's formatted here.
	let date = $state('');
	$effect(() => {
		if (day) date = formatDate(day.date, { weekday: 'long', day: 'numeric', month: 'long' });
	});

	let notice = $state<string | null>(null);
	let logOpen = $state(false);
	/** Bumped on each open, so the quick log starts afresh. */
	let logRound = $state(0);
	let logging = $state<PlannedSession | null>(null);

	function openLog(session: PlannedSession) {
		logging = session;
		logRound++;
		logOpen = true;
	}

	async function logged() {
		notice = `Logged. ${logging?.exercise.title ?? 'The session'} is done.`;
		await invalidateAll();
	}

	const scheduleHref = $derived(
		day ? `${resolve('/(app)/plan/new')}?date=${day.date}` : resolve('/(app)/plan/new')
	);
</script>

<svelte:head><title>Today · Toe Beans</title></svelte:head>

{#snippet logButton(session: PlannedSession)}
	<Button
		class="px-4"
		aria-haspopup="dialog"
		aria-label="Log {session.exercise.title} for {dogOf(session.dogId)?.name ?? 'the dog'}"
		onclick={() => openLog(session)}
	>
		<Icon name="log" />
		Log
	</Button>
{/snippet}

<PageHeader title="Today" subtitle={date} switcher />

{#if noDogs}
	<EmptyState
		icon="dog"
		title="Add your dog"
		text="Every training session, event and care task belongs to a dog, so start with yours."
	/>
	<div class="px-8">
		<Button href={resolve('/(app)/dogs/new')} class="w-full">Add a dog</Button>
	</div>
{:else}
	<div class="flex flex-col gap-6 px-4 pt-2 pb-8">
		<p aria-live="polite" class="rounded-2xl bg-soft px-4 py-3 empty:hidden">{notice ?? ''}</p>
		<RemindersBanner />
		<InstallBanner />

		{#if !day}
			<p role="alert" class="rounded-2xl border border-border bg-soft px-4 py-3">
				Couldn't load today — check your connection, then reload.
			</p>
		{:else}
			{#if training === 0}
				<EmptyState
					icon="paw"
					title="Nothing planned today"
					text="Plan a short session with one of the library’s exercises, and it shows up here on the day."
				/>
				<div class="flex flex-col gap-3">
					<!-- scheduleHref resolves the route; the query picks the date. -->
					<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
					<a href={scheduleHref} class={buttonVariants()}>
						<Icon name="schedule" />
						Schedule
					</a>
					<a href={resolve('/(app)/library')} class={buttonVariants({ variant: 'outline' })}>
						<Icon name="library" />
						Browse the library
					</a>
				</div>
			{/if}
			{#if overdue.length > 0}
				<section aria-labelledby="overdue-heading" class="flex flex-col gap-3">
					<div class="flex items-center justify-between gap-2">
						<h2
							id="overdue-heading"
							class="flex items-center gap-2 font-display text-lg font-semibold text-warn"
						>
							<Icon name="alert" size={20} />
							Overdue ({overdue.length})
						</h2>
						{#if overdue.length > 1}<SortButton section={order.overdue} name="Overdue" />{/if}
					</div>
					<ul data-list={order.overdue.key} class="flex flex-col gap-3">
						{#each overdue as session (session.id)}
							<li>
								<SessionCard
									{session}
									dog={dogOf(session.dogId)}
									day={session.date === day.date ? undefined : dayName(session.date, day.date)}
									action={logButton}
								/>
							</li>
						{/each}
					</ul>
				</section>
			{/if}

			{#if planned.length > 0}
				<section aria-labelledby="planned-heading" class="flex flex-col gap-3">
					<div class="flex items-center justify-between gap-2">
						<h2 id="planned-heading" class="font-display text-lg font-semibold">Planned</h2>
						{#if planned.length > 1}<SortButton section={order.planned} name="Planned" />{/if}
					</div>
					<ul data-list={order.planned.key} class="flex flex-col gap-3">
						{#each planned as session (session.id)}
							<li>
								<SessionCard {session} dog={dogOf(session.dogId)} action={logButton} />
							</li>
						{/each}
					</ul>
				</section>
			{/if}

			{#if done.length > 0}
				<section aria-labelledby="done-heading" class="flex flex-col gap-3">
					<div class="flex items-center justify-between gap-2">
						<h2 id="done-heading" class="font-display text-lg font-semibold">Done</h2>
						{#if done.length > 1}<SortButton section={order.done} name="Done" />{/if}
					</div>
					<ul data-list={order.done.key} class="flex flex-col gap-3">
						{#each done as item (item.log?.id ?? item.task?.id)}
							<li>
								{#if item.log}
									<LogCard log={item.log} dog={dogOf(item.log.dogId)} />
								{:else if item.task}
									<CareCard task={item.task} dog={dogOf(item.task.dogId)} today={day.date} />
								{/if}
							</li>
						{/each}
					</ul>
				</section>
			{/if}

			{#if skipped.length > 0}
				<!-- The button sits beside the summary, not in it, and stays while it's folded. -->
				<div class="relative">
					<details class="group">
						<summary
							class="flex min-h-12 cursor-pointer list-none items-center gap-2 pr-12 font-display text-lg font-semibold text-muted-foreground"
						>
							<Icon name="forward" size={20} class="transition-transform group-open:rotate-90" />
							Skipped ({skipped.length})
						</summary>
						<ul data-list={order.skipped.key} class="flex flex-col gap-3 pt-3">
							{#each skipped as item (item.session?.id ?? item.task?.id)}
								<li>
									{#if item.session}
										<SessionCard session={item.session} dog={dogOf(item.session.dogId)} />
									{:else if item.task}
										<CareCard task={item.task} dog={dogOf(item.task.dogId)} today={day.date} />
									{/if}
								</li>
							{/each}
						</ul>
					</details>
					{#if skipped.length > 1}
						<SortButton
							section={order.skipped}
							name="Skipped"
							class="absolute top-0 -right-3 m-0"
						/>
					{/if}
				</div>
			{/if}

			{#if comingUp.length > 0}
				<section aria-labelledby="coming-up-heading" class="flex flex-col gap-3">
					<div class="flex items-center justify-between gap-2">
						<h2 id="coming-up-heading" class="font-display text-lg font-semibold">Coming up</h2>
						{#if comingUp.length > 1}
							<SortButton section={order.comingUp} name="Coming up" />
						{/if}
					</div>
					<ul data-list={order.comingUp.key} class="flex flex-col gap-3">
						{#each comingUp as task (task.id)}
							<li><CareCard {task} dog={dogOf(task.dogId)} today={day.date} /></li>
						{/each}
					</ul>
				</section>
			{/if}
		{/if}
	</div>
{/if}

<AddMenu dogs={data.dogs} timeZone={data.household.timeZone} {scheduleHref} />

{#if logging && data.dogs}
	{#key logRound}
		<QuickLogSheet
			bind:open={logOpen}
			target={{ kind: 'session', session: logging }}
			dogs={data.dogs}
			timeZone={data.household.timeZone}
			onfinished={logged}
		/>
	{/key}
{/if}
