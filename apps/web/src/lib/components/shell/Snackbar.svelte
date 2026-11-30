<script lang="ts">
	// What a sheet just saved, above the bottom bar where it's seen whatever the scroll (ui.md
	// §5.2), as the Add menu's snackbar, for pages without that menu. Dismissed by its button.
	import Icon from '#lib/components/icon/Icon.svelte';
	import { Button } from '#lib/components/ui/button/index.js';

	interface Props {
		message: string | null;
	}

	let { message = $bindable() }: Props = $props();
</script>

{#if message}
	<div class="h-20" aria-hidden="true"></div>
	<div
		class="pointer-events-none fixed inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-30 mx-auto flex max-w-xl px-4"
	>
		<div
			role="status"
			class="pointer-events-auto flex w-full items-center gap-2 rounded-2xl border border-border bg-card py-1 pr-1 pl-4 shadow-lg"
		>
			<span class="flex-1 py-2">{message}</span>
			<Button variant="ghost" size="icon" aria-label="Dismiss" onclick={() => (message = null)}>
				<Icon name="close" />
			</Button>
		</div>
	</div>
{/if}
