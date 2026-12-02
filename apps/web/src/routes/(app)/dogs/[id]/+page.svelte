<script lang="ts">
	// A dog's profile (ui.md §4.5): a compact header, the photo beside the age and time since
	// adoption, then the notes, clamped. Change photo, Edit details and Archive are in the overflow
	// sheet (the photo opens Change photo too); archiving is confirmed there (§5.3) and can be
	// undone. Below, two tabs kept in the URL (`?tab=care`), so Back and links land on the right one:
	// *Training*, the dog's last 7 days (D53), its training goals (D52) and ideas to start with
	// (D54); *Care*, its health, weight and vet (D51), then what to ask the vet about (D54).
	import { tick } from 'svelte';
	import { goto, invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { Dog } from '@toe-beans/contracts';
	import DogCareRecords from '#lib/components/care/DogCareRecords.svelte';
	import DogAvatar from '#lib/components/dogs/DogAvatar.svelte';
	import DogPhotoSheet from '#lib/components/dogs/DogPhotoSheet.svelte';
	import DogGoals from '#lib/components/goals/DogGoals.svelte';
	import DogLastSevenDays from '#lib/components/progress/DogLastSevenDays.svelte';
	import DogStarterPlan from '#lib/components/starter-plan/DogStarterPlan.svelte';
	import Icon from '#lib/components/icon/Icon.svelte';
	import BackLink from '#lib/components/shell/BackLink.svelte';
	import PageHeader from '#lib/components/shell/PageHeader.svelte';
	import Snackbar from '#lib/components/shell/Snackbar.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Sheet from '#lib/components/ui/sheet/index.js';
	import { createApiClient } from '#lib/api-client/index.js';
	import { adoptedText, ageText } from '#lib/dogs/age.js';
	import { todayIn } from '#lib/planner/dates.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const api = createApiClient((input, init) => fetch(input, init));
	const today = $derived(todayIn(data.household.timeZone));

	type Status = 'idle' | 'working' | 'failed' | 'conflict';
	let notice = $state<string | null>(null);
	/** What a care record's sheet saved, seen wherever the page is scrolled to. */
	let snack = $state<string | null>(null);

	let photoOpen = $state(false);

	type Tab = 'training' | 'care';
	const TABS: { id: Tab; label: string }[] = [
		{ id: 'training', label: 'Training' },
		{ id: 'care', label: 'Care' }
	];
	const tab = $derived<Tab>(page.url.searchParams.get('tab') === 'care' ? 'care' : 'training');

	/** Adds a history entry, so Back returns to the tab before; the scroll stays where it was. */
	async function choose(next: Tab, focus = false) {
		if (!data.dog) return;
		const base = resolve('/(app)/dogs/[id]', { id: data.dog.id });
		// The route is resolved in base; the query holds the tab.
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		await goto(next === 'care' ? `${base}?tab=care` : base, { reset: false });
		if (focus) {
			await tick();
			document.getElementById(`tab-${next}`)?.focus();
		}
	}

	/** Arrow keys, Home and End move between the tabs (the ARIA tabs pattern). */
	function onTabKey(event: KeyboardEvent) {
		const at = TABS.findIndex((t) => t.id === tab);
		const to =
			event.key === 'ArrowRight'
				? (at + 1) % TABS.length
				: event.key === 'ArrowLeft'
					? (at - 1 + TABS.length) % TABS.length
					: event.key === 'Home'
						? 0
						: event.key === 'End'
							? TABS.length - 1
							: null;
		if (to === null) return;
		event.preventDefault();
		void choose(TABS[to]!.id, true);
	}

	/** Long notes are clamped to three lines until asked for. */
	let notesOpen = $state(false);

	let menuOpen = $state(false);
	let confirming = $state(false);
	let archiveStatus = $state<Status>('idle');

	function openMenu() {
		confirming = false;
		archiveStatus = 'idle';
		menuOpen = true;
	}

	/** A 412 means it changed elsewhere: close, reload, and say so above the fresh profile. */
	async function conflicted(close: () => void) {
		close();
		notice = `${data.dog?.name ?? 'This dog'} was changed somewhere else, so nothing was saved. This is the latest version.`;
		await invalidateAll();
	}

	/** Resolves to a message for the sheet, or null once it can close. */
	async function savePhoto(photo: Blob): Promise<string | null> {
		if (!data.dog) return null;
		const form = new FormData();
		form.set('photo', photo, 'photo.jpg');
		const result = await api.send('PUT', `/dogs/${data.dog.id}/photo`, {
			form,
			ifMatch: data.dog.etag,
			schema: Dog
		});
		if (result.ok) {
			notice = 'Photo changed.';
			await invalidateAll();
			return null;
		}
		const problem = result.error.kind === 'problem' ? result.error.problem : null;
		if (problem?.status === 412) {
			await conflicted(() => (photoOpen = false));
			return null;
		}
		if (problem?.status === 400) return problem.errors?.['photo']?.[0] ?? 'Choose another photo.';
		if (problem?.status === 401) return "You've been signed out. Sign in again, then save.";
		return "Couldn't save — check your connection, then try again.";
	}

	async function setArchived(archived: boolean) {
		if (!data.dog) return;
		archiveStatus = 'working';
		const result = await api.send('PATCH', `/dogs/${data.dog.id}`, {
			body: { archived },
			ifMatch: data.dog.etag,
			schema: Dog
		});
		if (result.ok) {
			menuOpen = false;
			archiveStatus = 'idle';
			notice = archived
				? `${data.dog.name} is archived. Their history stays, and you can bring them back here.`
				: `${data.dog.name} is back.`;
			await invalidateAll();
			return;
		}
		const problem = result.error.kind === 'problem' ? result.error.problem : null;
		if (problem?.status === 412) return conflicted(() => (menuOpen = false));
		archiveStatus = 'failed';
	}
</script>

<svelte:head><title>{data.dog?.name ?? 'Dog'} · Toe Beans</title></svelte:head>

<PageHeader title={data.dog?.name ?? 'Dog'}>
	<div class="flex items-center justify-between">
		<BackLink href={resolve('/(app)/dogs')} label="Dogs" />
		{#if data.dog}
			<Button
				variant="ghost"
				size="icon"
				aria-label="More for {data.dog.name}"
				aria-haspopup="dialog"
				onclick={openMenu}
			>
				<Icon name="overflow" />
			</Button>
		{/if}
	</div>
</PageHeader>

<div class="flex flex-col gap-6 px-4 pt-2">
	<p aria-live="polite" class="text-sm text-muted-foreground empty:hidden">{notice ?? ''}</p>

	{#if !data.dog}
		<p role="alert" class="rounded-2xl border border-border bg-soft px-4 py-3">
			Couldn't load this dog — check your connection, then reload.
		</p>
	{:else}
		{@const dog = data.dog}
		{#if dog.archived}
			<section class="flex flex-col gap-3 rounded-2xl border border-border bg-soft px-4 py-3">
				<p>
					{dog.name} is archived: their history stays, but they're not in the dog switcher or on new records.
				</p>
				{#if archiveStatus === 'failed'}
					<p role="alert">Couldn't bring {dog.name} back — check your connection.</p>
				{/if}
				<Button
					variant="outline"
					disabled={archiveStatus === 'working'}
					onclick={() => setArchived(false)}
				>
					<Icon name={archiveStatus === 'working' ? 'saving' : 'unarchive'} />
					{archiveStatus === 'failed' ? 'Retry' : `Bring ${dog.name} back`}
				</Button>
			</section>
		{/if}

		<div class="flex items-center gap-4">
			<button
				type="button"
				class="shrink-0 rounded-full focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
				aria-label="Change {dog.name}'s photo"
				aria-haspopup="dialog"
				onclick={() => (photoOpen = true)}
			>
				<DogAvatar {dog} size={96} label="{dog.name}'s photo" />
			</button>
			<dl class="flex min-w-0 flex-col gap-1">
				<div class="flex flex-wrap gap-x-2">
					<dt class="text-muted-foreground">Age</dt>
					<dd class="font-bold">{dog.birth ? ageText(dog.birth, today) : 'Not known'}</dd>
				</div>
				{#if dog.adoptionDate}
					<div class="flex flex-wrap gap-x-2">
						<!-- "Adopted 2 weeks ago" says what it is. -->
						<dt class="sr-only">Adoption</dt>
						<dd class="font-bold">{adoptedText(dog.adoptionDate, today)}</dd>
					</div>
				{/if}
			</dl>
		</div>
		{#if dog.notes}
			<div class="flex flex-col items-start gap-1">
				<p id="dog-notes" class="whitespace-pre-line {notesOpen ? '' : 'line-clamp-3'}">
					<span class="sr-only">Notes: </span>{dog.notes}
				</p>
				{#if dog.notes.length > 120 || dog.notes.split('\n').length > 3}
					<Button
						variant="link"
						class="h-12 px-0"
						aria-controls="dog-notes"
						aria-expanded={notesOpen}
						onclick={() => (notesOpen = !notesOpen)}
					>
						{notesOpen ? 'Show less' : 'Show all of the notes'}
					</Button>
				{/if}
			</div>
		{/if}

		<div
			role="tablist"
			aria-label="{dog.name}'s profile"
			tabindex="-1"
			class="sticky top-0 z-10 -mx-4 flex border-b border-border bg-background px-4"
			onkeydown={onTabKey}
		>
			{#each TABS as t (t.id)}
				<button
					type="button"
					role="tab"
					id="tab-{t.id}"
					aria-selected={tab === t.id}
					aria-controls="panel-{t.id}"
					tabindex={tab === t.id ? 0 : -1}
					class="min-h-12 flex-1 border-b-2 font-bold focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none {tab ===
					t.id
						? 'border-primary text-primary'
						: 'border-transparent text-muted-foreground'}"
					onclick={() => choose(t.id)}
				>
					{t.label}
				</button>
			{/each}
		</div>

		<div
			role="tabpanel"
			id="panel-training"
			aria-labelledby="tab-training"
			hidden={tab !== 'training'}
			class="flex flex-col gap-6"
		>
			<DogLastSevenDays {dog} summary={data.lastSevenDays} />
			<DogGoals
				{dog}
				goals={data.goals}
				exercises={data.exercises}
				timeZone={data.household.timeZone}
				onfinished={async (message) => {
					snack = message;
					await invalidateAll();
				}}
			/>
			<DogStarterPlan
				{dog}
				part="exercises"
				plan={data.starterPlan}
				onfinished={async (message) => {
					snack = message;
					await invalidateAll();
				}}
			/>
		</div>

		<div
			role="tabpanel"
			id="panel-care"
			aria-labelledby="tab-care"
			hidden={tab !== 'care'}
			class="flex flex-col gap-6"
		>
			<DogCareRecords
				{dog}
				weights={data.weights}
				healthNotes={data.healthNotes}
				contacts={data.contacts}
				{today}
				onfinished={async (message) => {
					snack = message;
					await invalidateAll();
				}}
			/>
			<DogStarterPlan
				{dog}
				part="care"
				plan={data.starterPlan}
				onfinished={async (message) => {
					snack = message;
					await invalidateAll();
				}}
			/>
		</div>

		<DogPhotoSheet
			bind:open={photoOpen}
			title="Change photo"
			description="The new photo replaces {dog.name}'s current one for everyone in the household."
			confirmLabel="Save photo"
			onconfirm={savePhoto}
		/>

		<Sheet.Root bind:open={menuOpen}>
			<Sheet.Content side="bottom" class="mx-auto max-w-xl px-4 pt-6 pb-4">
				{#if confirming}
					<Sheet.Header class="p-0 pr-12 text-left">
						<Sheet.Title class="font-display text-xl font-semibold">
							Archive {dog.name}?
						</Sheet.Title>
						<Sheet.Description class="text-base">
							{dog.name}'s training, events and care stay in History. Their planned sessions are
							cancelled, and their care tasks set aside with no reminders. They leave the dog
							switcher and can't be picked for new records. You can bring them back from their
							profile, with their sessions still ahead and their care tasks.
						</Sheet.Description>
					</Sheet.Header>
					{#if archiveStatus === 'failed'}
						<p role="alert" class="rounded-2xl border border-border bg-soft px-4 py-3 text-base">
							Couldn't archive {dog.name} — check your connection.
						</p>
					{/if}
					<Button
						variant="destructive"
						class="w-full"
						disabled={archiveStatus === 'working'}
						onclick={() => setArchived(true)}
					>
						{#if archiveStatus === 'working'}
							<Icon name="saving" class="animate-spin" />
							Archiving…
						{:else if archiveStatus === 'failed'}
							Retry
						{:else}
							Archive {dog.name}
						{/if}
					</Button>
				{:else}
					<Sheet.Header class="p-0 pr-12 text-left">
						<Sheet.Title class="font-display text-xl font-semibold">{dog.name}</Sheet.Title>
						<Sheet.Description class="sr-only">Actions for {dog.name}</Sheet.Description>
					</Sheet.Header>
					<Button
						variant="ghost"
						class="w-full justify-start"
						aria-haspopup="dialog"
						onclick={() => {
							menuOpen = false;
							photoOpen = true;
						}}
					>
						<Icon name="camera" />
						Change photo
					</Button>
					<Button
						href={resolve('/(app)/dogs/[id]/edit', { id: dog.id })}
						variant="ghost"
						class="w-full justify-start"
					>
						<Icon name="edit" />
						Edit details
					</Button>
					{#if !dog.archived}
						<Button
							variant="ghost"
							class="w-full justify-start text-destructive"
							onclick={() => (confirming = true)}
						>
							<Icon name="archive" />
							Archive {dog.name}
						</Button>
					{/if}
				{/if}
			</Sheet.Content>
		</Sheet.Root>
	{/if}
</div>

<Snackbar bind:message={snack} />
