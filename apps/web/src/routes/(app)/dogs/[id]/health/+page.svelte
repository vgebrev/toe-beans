<script lang="ts">
	// All of a dog's health notes (ui.md §4.5, D51), newest first with the section's sort button
	// (§5.6), each opening its sheet; *Add a health note* leads the page (§5.1).
	import { invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { HealthNote } from '@toe-beans/contracts';
	import HealthNoteList from '#lib/components/care/HealthNoteList.svelte';
	import HealthNoteSheet from '#lib/components/care/HealthNoteSheet.svelte';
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
	const order = sectionOrder('health-notes', 'past');
	const notes = $derived(order.sort(data.healthNotes ?? [], (n) => n.date + n.id));

	let sheetOpen = $state(false);
	let editing = $state<HealthNote | null>(null);
	let session = $state(0);
	let snack = $state<string | null>(null);
	function openSheet(note: HealthNote | null) {
		editing = note;
		session++;
		sheetOpen = true;
	}
</script>

<svelte:head><title>{data.dog?.name ?? 'Dog'}'s health notes · Toe Beans</title></svelte:head>

<PageHeader title="{data.dog?.name ?? 'Dog'}'s health notes">
	{#if data.dog}
		<BackLink
			href={resolve('/(app)/dogs/[id]', { id: data.dog.id }) + '?tab=care'}
			label={data.dog.name}
		/>
	{/if}
</PageHeader>

<div class="flex flex-col gap-6 px-4 pt-2">
	{#if !data.dog || data.healthNotes === null}
		<p role="alert" class="rounded-2xl border border-border bg-soft px-4 py-3">
			Couldn't load the health notes — check your connection, then reload.
		</p>
	{:else}
		{#if !data.dog.archived}
			<Button class="w-full" aria-haspopup="dialog" onclick={() => openSheet(null)}>
				<Icon name="add" />
				Add a health note
			</Button>
		{/if}
		{#if notes.length === 0}
			<EmptyState
				icon="health-note"
				title="No health notes yet"
				text="Notes on what happened when: a limp, an upset tummy, what the vet said."
			/>
		{:else}
			<section aria-labelledby="notes-heading" class="flex flex-col gap-3">
				<div class="flex items-center justify-between gap-2">
					<h2 id="notes-heading" class="font-display text-lg font-semibold">
						{notes.length === 1 ? '1 note' : `${notes.length} notes`}
					</h2>
					{#if notes.length > 1}<SortButton section={order} />{/if}
				</div>
				<HealthNoteList {notes} {today} listKey={order.key} onopen={openSheet} />
			</section>
		{/if}
	{/if}
</div>

{#if data.dog}
	{#key session}
		<HealthNoteSheet
			bind:open={sheetOpen}
			dog={data.dog}
			note={editing}
			{today}
			onfinished={async (message) => {
				snack = message;
				await invalidateAll();
			}}
		/>
	{/key}
{/if}

<Snackbar bind:message={snack} />
