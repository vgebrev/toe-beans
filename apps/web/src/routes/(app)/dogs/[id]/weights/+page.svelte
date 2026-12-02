<script lang="ts">
	// All of a dog's weights (ui.md §4.5, D51), newest first with the section's sort button
	// (§5.6), each opening its sheet; *Add weight* leads the page (§5.1).
	import { invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { Weight } from '@toe-beans/contracts';
	import WeightList from '#lib/components/care/WeightList.svelte';
	import WeightSheet from '#lib/components/care/WeightSheet.svelte';
	import Icon from '#lib/components/icon/Icon.svelte';
	import SortButton from '#lib/components/list/SortButton.svelte';
	import BackLink from '#lib/components/shell/BackLink.svelte';
	import EmptyState from '#lib/components/shell/EmptyState.svelte';
	import PageHeader from '#lib/components/shell/PageHeader.svelte';
	import Snackbar from '#lib/components/shell/Snackbar.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { sectionOrder } from '#lib/client/list-order.svelte.js';
	import { todayIn } from '#lib/planner/dates.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const today = $derived(todayIn(data.household.timeZone));
	const order = sectionOrder('weights', 'past');
	const weights = $derived(order.sort(data.weights ?? [], (w) => w.date + w.id));

	let sheetOpen = $state(false);
	let editing = $state<Weight | null>(null);
	let session = $state(0);
	let snack = $state<string | null>(null);
	function openSheet(weight: Weight | null) {
		editing = weight;
		session++;
		sheetOpen = true;
	}
</script>

<svelte:head><title>{data.dog?.name ?? 'Dog'}'s weight · Toe Beans</title></svelte:head>

<PageHeader title="{data.dog?.name ?? 'Dog'}'s weight">
	{#if data.dog}
		<BackLink
			href={resolve('/(app)/dogs/[id]', { id: data.dog.id }) + '?tab=care'}
			label={data.dog.name}
		/>
	{/if}
</PageHeader>

<div class="flex flex-col gap-6 px-4 pt-2">
	{#if !data.dog || data.weights === null}
		<p role="alert" class="rounded-2xl border border-border bg-soft px-4 py-3">
			Couldn't load the weights — check your connection, then reload.
		</p>
	{:else}
		{#if !data.dog.archived}
			<Button class="w-full" aria-haspopup="dialog" onclick={() => openSheet(null)}>
				<Icon name="add" />
				Add weight
			</Button>
		{/if}
		{#if weights.length === 0}
			<EmptyState
				icon="weight"
				title="No weights yet"
				text="Weigh-ins over time, to see how {data.dog.name} is growing."
			/>
		{:else}
			<section aria-labelledby="weights-heading" class="flex flex-col gap-3">
				<div class="flex items-center justify-between gap-2">
					<h2 id="weights-heading" class="font-display text-lg font-semibold">
						{weights.length === 1 ? '1 weight' : `${weights.length} weights`}
					</h2>
					{#if weights.length > 1}<SortButton section={order} />{/if}
				</div>
				<WeightList {weights} {today} listKey={order.key} onopen={openSheet} />
			</section>
		{/if}
	{/if}
</div>

{#if data.dog}
	{#key session}
		<WeightSheet
			bind:open={sheetOpen}
			dog={data.dog}
			weight={editing}
			{today}
			onfinished={async (message) => {
				snack = message;
				await invalidateAll();
			}}
		/>
	{/key}
{/if}

<Snackbar bind:message={snack} />
