<script lang="ts">
	// Care (ui.md §2.1, J6, FR-10, scenario 7): the switcher's dog's care tasks, or every dog's.
	// *Overdue* (still upcoming on a day that's gone), *Coming up* in the next week soonest first,
	// then *Later* and *Done and cancelled*, folded. What's ahead runs soonest first and *Done and
	// cancelled* latest due first, each section's button turning its own round (§5.1, P1-I).
	// *Done and cancelled* is fetched when it's opened, a page at a time in its order, so the
	// database sorts it. Each card opens its task. Tasks of an archived dog wait, out of sight,
	// until the dog comes back (architecture D30). *Add care task* leads the page, and the "+"
	// offers it first.
	import { onMount, untrack } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { COMING_UP_DAYS, ClosedCareTasks, type CareTask, type Dog } from '@toe-beans/contracts';
	import { createApiClient } from '#lib/api-client/index.js';
	import { sectionOrder } from '#lib/client/list-order.svelte.js';
	import CareCard from '#lib/components/care/CareCard.svelte';
	import Icon from '#lib/components/icon/Icon.svelte';
	import SortButton from '#lib/components/list/SortButton.svelte';
	import AddMenu from '#lib/components/shell/AddMenu.svelte';
	import EmptyState from '#lib/components/shell/EmptyState.svelte';
	import PageHeader from '#lib/components/shell/PageHeader.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { getActiveDog } from '#lib/dogs/active-dog.svelte.js';
	import { addDays } from '#lib/planner/dates.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const active = getActiveDog();
	const dogs = $derived(data.dogs ?? []);
	const current = $derived(dogs.filter((d) => !d.archived));
	const selectedDog = $derived(active.among(current));
	/** Whose health and weight the link opens: the switcher's dog, or the only one. */
	const recordsDog = $derived(selectedDog ?? (current.length === 1 ? current[0] : undefined));
	const dogOf = (dogId: string): Dog | undefined => dogs.find((d) => d.id === dogId);
	const mine = (list: readonly CareTask[]) =>
		list.filter((t) => !selectedDog || t.dogId === selectedDog.id);

	const order = {
		overdue: sectionOrder('care-overdue', 'ahead'),
		upcoming: sectionOrder('care-coming-up', 'ahead'),
		later: sectionOrder('care-later', 'ahead'),
		closed: sectionOrder('care-closed', 'past')
	};
	const due = (t: CareTask) => `${t.dueDate} ${t.dueTime ?? ''}`;
	const overdue = $derived(
		order.overdue.sort(
			mine(data.care?.upcoming ?? []).filter((t) => t.overdue),
			due
		)
	);
	// The same week ahead as Today's *Coming up*; anything further off is *Later*.
	const horizon = $derived(addDays(data.today, COMING_UP_DAYS));
	const upcoming = $derived(
		order.upcoming.sort(
			mine(data.care?.upcoming ?? []).filter((t) => !t.overdue && t.dueDate <= horizon),
			due
		)
	);
	const later = $derived(
		order.later.sort(
			mine(data.care?.upcoming ?? []).filter((t) => t.dueDate > horizon),
			due
		)
	);
	const counts = $derived(data.care?.closedCounts ?? {});
	const closedCount = $derived(
		selectedDog
			? (counts[selectedDog.id] ?? 0)
			: Object.values(counts).reduce((sum, n) => sum + n, 0)
	);
	const nothing = $derived(
		overdue.length + upcoming.length + later.length === 0 && closedCount === 0
	);
	const notice = $derived(page.state.notice ?? null);

	// *Done and cancelled*: the switcher's dog's, or every current dog's, fetched when opened.
	const api = createApiClient((input, init) => fetch(input, init));
	let closedOpen = $state(false);
	let closedTasks = $state<CareTask[]>([]);
	let closedNext = $state<string | undefined>();
	let closedStatus = $state<'idle' | 'loading' | 'ready' | 'failed' | 'more' | 'more-failed'>(
		'idle'
	);
	/** Bumped on each fresh load, so an answer to an older one is dropped. */
	let closedRound = 0;

	async function loadClosed(cursor?: string) {
		const mineRound = cursor ? closedRound : ++closedRound;
		closedStatus = cursor ? 'more' : 'loading';
		const query = new URLSearchParams({
			order: order.closed.order,
			...(selectedDog && { dog: selectedDog.id }),
			...(cursor && { cursor })
		});
		const result = await api.get(`/care-tasks/closed?${query}`, ClosedCareTasks);
		if (mineRound !== closedRound) return;
		if (!result.ok) {
			closedStatus = cursor ? 'more-failed' : 'failed';
			return;
		}
		closedTasks = cursor ? [...closedTasks, ...result.data.tasks] : result.data.tasks;
		closedNext = result.data.next;
		closedStatus = 'ready';
	}

	// Another dog in the switcher asks again, if it's been asked at all.
	let closedDog: string | null = null;
	$effect(() => {
		const id = selectedDog?.id ?? null;
		if (id === closedDog) return;
		closedDog = id;
		untrack(() => {
			if (closedStatus !== 'idle') void loadClosed();
		});
	});

	function toggleClosed(event: Event) {
		closedOpen = (event.currentTarget as HTMLDetailsElement).open;
		if (closedOpen && closedStatus === 'idle') void loadClosed();
	}

	onMount(() => {
		const refresh = () => {
			if (document.visibilityState !== 'visible') return;
			void invalidateAll();
			if (closedOpen) void loadClosed();
		};
		document.addEventListener('visibilitychange', refresh);
		return () => document.removeEventListener('visibilitychange', refresh);
	});
</script>

<svelte:head><title>Care · Toe Beans</title></svelte:head>

<PageHeader title="Care" switcher />

{#if data.dogs !== null && current.length === 0}
	<EmptyState
		icon="dog"
		title="Add your dog"
		text="Every care task belongs to a dog, so start with yours."
	/>
	<div class="px-8">
		<Button href={resolve('/(app)/dogs/new')} class="w-full">Add a dog</Button>
	</div>
{:else}
	<div class="flex flex-col gap-6 px-4 pt-2 pb-8">
		<p aria-live="polite" class="rounded-2xl bg-soft px-4 py-3 empty:hidden">{notice ?? ''}</p>

		<Button href={resolve('/(app)/care/new')}>
			<Icon name="add" />
			Add care task
		</Button>

		<!-- The dog's care records and the household's contacts (D51) are a tap from here. -->
		<nav aria-label="Care records" class="-mt-2 flex flex-wrap gap-x-4">
			{#if recordsDog}
				<!-- Resolved, with the section's anchor after it. -->
				<!-- eslint-disable svelte/no-navigation-without-resolve -->
				<a
					href={resolve('/(app)/dogs/[id]', { id: recordsDog.id }) + '?tab=care#health-heading'}
					class="flex min-h-12 items-center gap-2 font-bold text-primary"
				>
					<Icon name="health-note" size={20} />
					{recordsDog.name}'s health and weight
				</a>
				<!-- eslint-enable svelte/no-navigation-without-resolve -->
			{/if}
			<a
				href={resolve('/(app)/contacts')}
				class="flex min-h-12 items-center gap-2 font-bold text-primary"
			>
				<Icon name="contacts" size={20} />
				Vet and contacts
			</a>
		</nav>

		{#if !data.care}
			<p role="alert" class="rounded-2xl border border-border bg-soft px-4 py-3">
				Couldn't load care tasks — check your connection, then reload.
			</p>
		{:else if nothing}
			<EmptyState
				icon="vaccination"
				title="No care tasks yet"
				text="Add vaccinations, deworming, vet visits and puppy school, and they show up here and on Today in the week before."
			/>
		{:else}
			{#if overdue.length > 0}
				<section aria-labelledby="care-overdue-heading" class="flex flex-col gap-3">
					<div class="flex items-center justify-between gap-2">
						<h2
							id="care-overdue-heading"
							class="flex items-center gap-2 font-display text-lg font-semibold text-warn"
						>
							<Icon name="alert" size={20} />
							Overdue ({overdue.length})
						</h2>
						{#if overdue.length > 1}<SortButton section={order.overdue} name="Overdue" />{/if}
					</div>
					<ul data-list={order.overdue.key} class="flex flex-col gap-3">
						{#each overdue as task (task.id)}
							<li><CareCard {task} dog={dogOf(task.dogId)} today={data.today} /></li>
						{/each}
					</ul>
				</section>
			{/if}

			<section aria-labelledby="care-upcoming-heading" class="flex flex-col gap-3">
				<div class="flex items-center justify-between gap-2">
					<h2 id="care-upcoming-heading" class="font-display text-lg font-semibold">Coming up</h2>
					{#if upcoming.length > 1}
						<SortButton section={order.upcoming} name="Coming up" />
					{/if}
				</div>
				{#if upcoming.length === 0}
					<p class="text-muted-foreground">
						Nothing coming up this week{selectedDog ? ` for ${selectedDog.name}` : ''}.
					</p>
				{:else}
					<ul data-list={order.upcoming.key} class="flex flex-col gap-3">
						{#each upcoming as task (task.id)}
							<li><CareCard {task} dog={dogOf(task.dogId)} today={data.today} /></li>
						{/each}
					</ul>
				{/if}
			</section>

			{#if later.length > 0}
				<!-- The button sits beside the summary, not in it, and stays while it's folded. -->
				<div class="relative">
					<details class="group">
						<summary
							class="flex min-h-12 cursor-pointer list-none items-center gap-2 pr-12 font-display text-lg font-semibold"
						>
							<Icon name="forward" size={20} class="transition-transform group-open:rotate-90" />
							Later ({later.length})
						</summary>
						<ul data-list={order.later.key} class="flex flex-col gap-3 pt-3">
							{#each later as task (task.id)}
								<li><CareCard {task} dog={dogOf(task.dogId)} today={data.today} /></li>
							{/each}
						</ul>
					</details>
					{#if later.length > 1}
						<SortButton section={order.later} name="Later" class="absolute top-0 -right-3 m-0" />
					{/if}
				</div>
			{/if}

			{#if closedCount > 0}
				<div class="relative">
					<details class="group" ontoggle={toggleClosed}>
						<summary
							class="flex min-h-12 cursor-pointer list-none items-center gap-2 pr-12 font-display text-lg font-semibold text-muted-foreground"
						>
							<Icon name="forward" size={20} class="transition-transform group-open:rotate-90" />
							Done and cancelled ({closedCount})
						</summary>
						<div class="flex flex-col gap-3 pt-3">
							{#if closedStatus === 'loading' || closedStatus === 'idle'}
								<div class="flex flex-col gap-3" aria-busy="true" aria-label="Loading">
									{#each [0, 1] as i (i)}
										<div class="h-16 animate-pulse rounded-2xl bg-soft"></div>
									{/each}
								</div>
							{:else if closedStatus === 'failed'}
								<div
									role="alert"
									class="flex flex-col gap-3 rounded-2xl border border-border bg-soft px-4 py-3"
								>
									<p>Couldn't load them — check your connection.</p>
									<Button variant="outline" class="self-start" onclick={() => loadClosed()}>
										Try again
									</Button>
								</div>
							{:else}
								{#if closedTasks.length === 0}
									<p class="text-muted-foreground">
										None{selectedDog ? ` for ${selectedDog.name}` : ''}.
									</p>
								{/if}
								<ul class="flex flex-col gap-3">
									{#each closedTasks as task (task.id)}
										<li><CareCard {task} dog={dogOf(task.dogId)} today={data.today} /></li>
									{/each}
								</ul>
								{#if closedStatus === 'more-failed'}
									<p role="alert" class="rounded-2xl border border-border bg-soft px-4 py-3">
										Couldn't load more — check your connection.
									</p>
								{/if}
								{#if closedNext}
									<Button
										variant="outline"
										class="w-full"
										disabled={closedStatus === 'more'}
										onclick={() => loadClosed(closedNext)}
									>
										{#if closedStatus === 'more'}
											<Icon name="saving" class="animate-spin" />
											Loading…
										{:else if closedStatus === 'more-failed'}
											Try again
										{:else}
											Load more
										{/if}
									</Button>
								{/if}
							{/if}
						</div>
					</details>
					{#if closedCount > 1}
						<SortButton
							section={order.closed}
							name="Done and cancelled"
							class="absolute top-0 -right-3 m-0"
							onchange={() => {
								if (closedStatus !== 'idle') void loadClosed();
							}}
						/>
					{/if}
				</div>
			{/if}
		{/if}
	</div>
{/if}

<AddMenu dogs={data.dogs} timeZone={data.household.timeZone} first="care" />
