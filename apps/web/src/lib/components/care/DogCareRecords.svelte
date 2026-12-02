<script lang="ts">
	// A dog's care records on its profile (ui.md §4.5, D51, FR-15): *Health* (what stays true, and
	// the latest dated notes), *Weight* (the latest, how it changed, and the latest few) and *Vet*
	// (the household's vets, with Call). Each has its full list a tap away. An
	// archived dog's records can be read but not added to.
	import { resolve } from '$app/paths';
	import type { Contact, Dog, HealthNote, Weight } from '@toe-beans/contracts';
	import ContactCard from '#lib/components/care/ContactCard.svelte';
	import ContactSheet from '#lib/components/care/ContactSheet.svelte';
	import HealthInfoSheet from '#lib/components/care/HealthInfoSheet.svelte';
	import HealthNoteList from '#lib/components/care/HealthNoteList.svelte';
	import HealthNoteSheet from '#lib/components/care/HealthNoteSheet.svelte';
	import WeightList from '#lib/components/care/WeightList.svelte';
	import WeightSheet from '#lib/components/care/WeightSheet.svelte';
	import Icon from '#lib/components/icon/Icon.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { formatDate } from '#lib/planner/dates.js';
	import { formatKg, weightChange } from '#lib/care/records.js';

	interface Props {
		dog: Dog;
		/** Newest first; null when they couldn't be loaded. */
		weights: Weight[] | null;
		healthNotes: HealthNote[] | null;
		contacts: Contact[] | null;
		today: string;
		onfinished: (message: string) => void | Promise<void>;
	}

	let { dog, weights, healthNotes, contacts, today, onfinished }: Props = $props();

	/** How many of each the profile shows before *See all*. */
	const SHOWN = 3;

	const vets = $derived(contacts?.filter((c) => c.kind === 'vet') ?? []);
	const latest = $derived(weights?.[0]);
	const previous = $derived(weights?.[1]);

	// One sheet open at a time, remounted for each opening so it starts from what it was given.
	type Open =
		| { kind: 'info' }
		| { kind: 'note'; note: HealthNote | null }
		| { kind: 'weight'; weight: Weight | null }
		| { kind: 'contact'; contact: Contact | null };
	let opened = $state<Open | null>(null);
	let sheetOpen = $state(false);
	let session = $state(0);
	function open(what: Open) {
		opened = what;
		session++;
		sheetOpen = true;
	}

	const sectionClass = 'flex flex-col gap-3';
	/** The sections' buttons wrap at large text sizes rather than pushing the page wide (ui.md §7). */
	const actionClass = 'h-auto min-h-12 max-w-full self-start py-2 text-left whitespace-normal';
	const headingClass = 'font-display text-lg font-semibold';
	const couldNotLoad = (what: string) =>
		`Couldn't load ${what} — check your connection, then reload.`;
</script>

{#snippet seeAll(href: string, count: number, what: string)}
	{#if count > SHOWN}
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
		<a {href} class="flex min-h-12 items-center gap-1 self-start font-bold text-primary">
			See all {count}
			{what}
			<Icon name="forward" size={20} />
		</a>
	{/if}
{/snippet}

<section aria-labelledby="health-heading" class={sectionClass}>
	<h2 id="health-heading" class={headingClass}>Health</h2>
	<div class="flex flex-col gap-2 rounded-2xl border border-border bg-soft px-4 py-3">
		<h3 class="text-sm text-muted-foreground">Health info</h3>
		{#if dog.healthInfo}
			<p class="break-words whitespace-pre-line">{dog.healthInfo}</p>
		{:else}
			<p class="text-muted-foreground">
				Allergies, conditions, medication, the microchip number, insurance: what a vet or a sitter
				should know.
			</p>
		{/if}
		{#if !dog.archived}
			<Button
				variant="outline"
				class={actionClass}
				aria-haspopup="dialog"
				onclick={() => open({ kind: 'info' })}
			>
				<Icon name={dog.healthInfo ? 'edit' : 'add'} />
				{dog.healthInfo ? 'Edit health info' : 'Add health info'}
			</Button>
		{/if}
	</div>

	<h3 class="font-bold">Health notes</h3>
	{#if healthNotes === null}
		<p role="alert" class="text-muted-foreground">{couldNotLoad('the health notes')}</p>
	{:else}
		{#if healthNotes.length === 0}
			<p class="text-muted-foreground">
				Notes on what happened when: a limp, an upset tummy, what the vet said.
			</p>
		{:else}
			<HealthNoteList
				notes={healthNotes.slice(0, SHOWN)}
				{today}
				clamp
				onopen={(note) => open({ kind: 'note', note })}
			/>
		{/if}
		{@render seeAll(
			resolve('/(app)/dogs/[id]/health', { id: dog.id }),
			healthNotes.length,
			'health notes'
		)}
		{#if !dog.archived}
			<Button
				variant="outline"
				class={actionClass}
				aria-haspopup="dialog"
				onclick={() => open({ kind: 'note', note: null })}
			>
				<Icon name="health-note" />
				Add a health note
			</Button>
		{/if}
	{/if}
</section>

<section aria-labelledby="weight-heading" class={sectionClass}>
	<h2 id="weight-heading" class={headingClass}>Weight</h2>
	{#if weights === null}
		<p role="alert" class="text-muted-foreground">{couldNotLoad('the weights')}</p>
	{:else}
		{#if latest}
			<p class="flex flex-col">
				<span class="font-display text-2xl font-semibold">{formatKg(latest.kg)}</span>
				<span class="text-sm text-muted-foreground">
					{formatDate(latest.date, undefined, undefined, today)}{#if previous}
						· {weightChange(latest.kg, previous.kg)} since {formatDate(
							previous.date,
							undefined,
							undefined,
							today
						)}{/if}
				</span>
			</p>
			<WeightList
				weights={weights.slice(0, SHOWN)}
				all={weights}
				{today}
				onopen={(weight) => open({ kind: 'weight', weight })}
			/>
		{:else}
			<p class="text-muted-foreground">Weigh-ins over time, to see how {dog.name} is growing.</p>
		{/if}
		{@render seeAll(resolve('/(app)/dogs/[id]/weights', { id: dog.id }), weights.length, 'weights')}
		{#if !dog.archived}
			<Button
				variant="outline"
				class={actionClass}
				aria-haspopup="dialog"
				onclick={() => open({ kind: 'weight', weight: null })}
			>
				<Icon name="weight" />
				Add weight
			</Button>
		{/if}
	{/if}
</section>

<section aria-labelledby="vet-heading" class={sectionClass}>
	<h2 id="vet-heading" class={headingClass}>Vet</h2>
	{#if contacts === null}
		<p role="alert" class="text-muted-foreground">{couldNotLoad('your contacts')}</p>
	{:else}
		{#if vets.length === 0}
			<p class="text-muted-foreground">
				Your vet's number, a tap away. Contacts are your household's, for all your dogs: the groomer
				and the walker go there too.
			</p>
			<Button
				variant="outline"
				class={actionClass}
				aria-haspopup="dialog"
				onclick={() => open({ kind: 'contact', contact: null })}
			>
				<Icon name="vet" />
				Add your vet
			</Button>
		{:else}
			<ul class="flex flex-col gap-2" aria-label="Vets">
				{#each vets as contact (contact.id)}
					<li>
						<ContactCard {contact} brief onedit={(c) => open({ kind: 'contact', contact: c })} />
					</li>
				{/each}
			</ul>
		{/if}
		<a
			href={resolve('/(app)/contacts')}
			class="flex min-h-12 items-center gap-1 self-start font-bold text-primary"
		>
			All contacts
			<Icon name="forward" size={20} />
		</a>
	{/if}
</section>

{#key session}
	{#if opened?.kind === 'info'}
		<HealthInfoSheet bind:open={sheetOpen} {dog} {onfinished} />
	{:else if opened?.kind === 'note'}
		<HealthNoteSheet bind:open={sheetOpen} {dog} note={opened.note} {today} {onfinished} />
	{:else if opened?.kind === 'weight'}
		<WeightSheet bind:open={sheetOpen} {dog} weight={opened.weight} {today} {onfinished} />
	{:else if opened?.kind === 'contact'}
		<ContactSheet bind:open={sheetOpen} contact={opened.contact} kind="vet" {onfinished} />
	{/if}
{/key}
