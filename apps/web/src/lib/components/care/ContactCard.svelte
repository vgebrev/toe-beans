<script lang="ts">
	// One of the household's contacts (ui.md §4.5, D51): the name and kind, Call, Email and
	// Directions links straight to the phone's dialler, mail app and maps app, the address and notes. Edit opens the
	// contact's sheet; the card itself isn't a button, so its links stay links.
	import type { Contact } from '@toe-beans/contracts';
	import Icon from '#lib/components/icon/Icon.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { onMount } from 'svelte';
	import { contactKindLabel, mapsHref, telHref } from '#lib/care/records.js';

	interface Props {
		contact: Contact;
		/** Leaves out the address and notes, for the dog profile. */
		brief?: boolean;
		onedit?: (contact: Contact) => void;
	}

	let { contact, brief = false, onedit }: Props = $props();

	// Known only in the browser; the server's page links to Google Maps until it is.
	let android = $state(false);
	onMount(() => {
		android = /Android/i.test(navigator.userAgent);
	});
</script>

<article class="flex flex-col gap-3 rounded-2xl border border-border px-4 py-3">
	<div class="flex items-start justify-between gap-3">
		<div class="flex min-w-0 flex-col">
			<h3 class="font-display text-lg font-semibold break-words">{contact.name}</h3>
			<span class="text-sm text-muted-foreground">{contactKindLabel[contact.kind]}</span>
		</div>
		{#if onedit}
			<Button
				variant="ghost"
				size="icon"
				class="-my-1 -mr-2 shrink-0"
				aria-label="Edit {contact.name}"
				aria-haspopup="dialog"
				onclick={() => onedit(contact)}
			>
				<Icon name="edit" size={20} />
			</Button>
		{/if}
	</div>
	{#if contact.phone || contact.email || contact.address}
		<div class="flex flex-wrap gap-2">
			{#if contact.phone}
				<!-- The number wraps at large text sizes rather than pushing the page wide. -->
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
				<Button
					href={telHref(contact.phone)}
					variant="outline"
					class="h-auto min-h-12 max-w-full py-2 text-left whitespace-normal"
				>
					<Icon name="call" />
					<span>Call <span class="font-normal">{contact.phone}</span></span>
				</Button>
			{/if}
			{#if contact.email}
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
				<Button href="mailto:{contact.email}" variant="outline" aria-label="Email {contact.email}">
					<Icon name="email" />
					Email
				</Button>
			{/if}
			{#if contact.address}
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
				<Button
					href={mapsHref(contact.address, android)}
					target={android ? undefined : '_blank'}
					rel="noopener noreferrer"
					variant="outline"
					aria-label="Directions to {contact.name}"
				>
					<Icon name="directions" />
					Directions
				</Button>
			{/if}
		</div>
	{/if}
	{#if !brief && contact.address}
		<p class="flex gap-2 whitespace-pre-line">
			<Icon name="address" size={20} class="mt-0.5 shrink-0 text-muted-foreground" />
			<span class="sr-only">Address:</span>
			{contact.address}
		</p>
	{/if}
	{#if !brief && contact.notes}
		<p class="text-sm whitespace-pre-line text-muted-foreground">{contact.notes}</p>
	{/if}
</article>
