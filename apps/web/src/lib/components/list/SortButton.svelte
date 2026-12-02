<script lang="ts">
	// A section's order button (ui.md §5.1, backlog P1-I): small to look at, at the right end of
	// the section's header, with a 48 px target that reaches past the header rather than making it
	// taller. The icon shows the order now; the label says what a tap does (*Show newest first*).
	// Both icons are drawn: before the app's code loads, the inline script in src/app.html shows
	// the other one for a section this device keeps reversed (§5.6).
	import type { SectionOrder } from '#lib/client/list-order.svelte.js';
	import Icon from '#lib/components/icon/Icon.svelte';
	import { cn } from '#lib/utils.js';

	interface Props {
		section: SectionOrder;
		/** What the list is, when the page has more than one: "Show newest first: Done". */
		name?: string;
		/** After the order changes, for a paged list to fetch again. */
		onchange?: () => void;
		class?: string;
	}

	let { section, name, onchange, class: className }: Props = $props();
</script>

<button
	type="button"
	class={cn(
		'-my-3 -mr-3 flex size-12 shrink-0 items-center justify-center rounded-full text-muted-foreground',
		className
	)}
	aria-label={name ? `${section.label}: ${name}` : section.label}
	data-order={section.order}
	data-sort={section.key}
	onclick={() => {
		section.toggle();
		onchange?.();
	}}
>
	<span data-sort-icon="now" class="flex">
		<Icon name={section.order === 'oldest' ? 'sortEarliest' : 'sortLatest'} size={20} />
	</span>
	<span data-sort-icon="flip" class="hidden">
		<Icon name={section.order === 'oldest' ? 'sortLatest' : 'sortEarliest'} size={20} />
	</span>
</button>
