<script lang="ts">
	// The household's contacts, from More and a dog's profile (ui.md §4.5, D51, FR-15): its vets,
	// groomer, daycare, kennel, walker and anyone else who looks after its dogs, vets first, each
	// with Call and Email. *Add a contact* leads the page (§5.1); each card's Edit opens its sheet.
	import { invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { Contact } from '@toe-beans/contracts';
	import ContactCard from '#lib/components/care/ContactCard.svelte';
	import ContactSheet from '#lib/components/care/ContactSheet.svelte';
	import Icon from '#lib/components/icon/Icon.svelte';
	import BackLink from '#lib/components/shell/BackLink.svelte';
	import EmptyState from '#lib/components/shell/EmptyState.svelte';
	import PageHeader from '#lib/components/shell/PageHeader.svelte';
	import Snackbar from '#lib/components/shell/Snackbar.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let sheetOpen = $state(false);
	let editing = $state<Contact | null>(null);
	let session = $state(0);
	let snack = $state<string | null>(null);
	function openSheet(contact: Contact | null) {
		editing = contact;
		session++;
		sheetOpen = true;
	}
</script>

<svelte:head><title>Contacts · Toe Beans</title></svelte:head>

<PageHeader title="Contacts">
	<BackLink href={resolve('/(app)/more')} label="More" />
</PageHeader>

<div class="flex flex-col gap-6 px-4 pt-2">
	{#if data.contacts === null}
		<p role="alert" class="rounded-2xl border border-border bg-soft px-4 py-3">
			Couldn't load the contacts — check your connection, then reload.
		</p>
	{:else}
		<Button class="w-full" aria-haspopup="dialog" onclick={() => openSheet(null)}>
			<Icon name="add" />
			Add a contact
		</Button>
		{#if data.contacts.length === 0}
			<EmptyState
				icon="contacts"
				title="No contacts yet"
				text="Your vet, groomer, daycare, kennel or walker, a tap away for everyone in your household."
			/>
		{:else}
			<ul class="flex flex-col gap-3" aria-label="Contacts">
				{#each data.contacts as contact (contact.id)}
					<li><ContactCard {contact} onedit={openSheet} /></li>
				{/each}
			</ul>
		{/if}
	{/if}
</div>

{#key session}
	<ContactSheet
		bind:open={sheetOpen}
		contact={editing}
		onfinished={async (message) => {
			snack = message;
			await invalidateAll();
		}}
	/>
{/key}

<Snackbar bind:message={snack} />
