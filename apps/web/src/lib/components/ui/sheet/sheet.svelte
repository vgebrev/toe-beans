<script lang="ts">
	// Toe Beans: every sheet joins the history while open, so the phone's Back closes it and the
	// page stays put (lib/navigation/sheet-history.ts, ui.md §5.7).
	import { Dialog as SheetPrimitive } from 'bits-ui';
	import { untrack } from 'svelte';
	import { sheets } from '#lib/navigation/sheets.js';

	let { open = $bindable(false), onOpenChange, ...restProps }: SheetPrimitive.RootProps = $props();

	// bits-ui reports only the person's own closing (×, a tap outside, Escape), never the page's.
	let byPerson = false;
	function changed(next: boolean) {
		if (!next) byPerson = true;
		onOpenChange?.(next);
	}

	// Registered in an effect, so only in the browser.
	let id = $state<string | null>(null);
	$effect(() => {
		const registered = sheets.register(() => (open = false));
		id = registered;
		return () => {
			id = null;
			sheets.unregister(registered);
		};
	});
	$effect(() => {
		if (id === null) return;
		const sheet = id;
		const isOpen = open;
		untrack(() => {
			if (isOpen) sheets.opened(sheet);
			else sheets.closed(sheet, byPerson);
			byPerson = false;
		});
	});
</script>

<SheetPrimitive.Root bind:open onOpenChange={changed} {...restProps} />
