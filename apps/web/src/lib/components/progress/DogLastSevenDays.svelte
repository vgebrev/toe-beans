<script lang="ts">
	// A dog's last 7 days on its profile (ui.md §4.5, architecture D53, FR-14): how often it
	// practised, how the plan went, how the logs said it went and what happened besides, a line each
	// when there's something to say. Practice and outcomes stay apart, and the outcomes are counts
	// side by side with Not assessed its own, never a rate or score. *See these days in History*
	// opens History on this dog and these days.
	import { resolve } from '$app/paths';
	import type { Dog, LastSevenDays } from '@toe-beans/contracts';
	import Icon from '#lib/components/icon/Icon.svelte';
	import OutcomeBadge from '#lib/components/training-log/OutcomeBadge.svelte';
	import { getActiveDog } from '#lib/dogs/active-dog.svelte.js';
	import {
		eventsLine,
		outcomeCounts,
		planLine,
		practiceLine
	} from '#lib/progress/last-seven-days.js';

	interface Props {
		dog: Dog;
		/** Null when it couldn't be loaded. */
		summary: LastSevenDays | null;
	}

	let { dog, summary }: Props = $props();
	const active = getActiveDog();

	const practice = $derived(summary && practiceLine(summary));
	const plan = $derived(summary && planLine(summary));
	const outcomes = $derived(summary ? outcomeCounts(summary) : []);
	const events = $derived(summary && eventsLine(summary));
	const anything = $derived(Boolean(practice || plan || events));
</script>

<section aria-labelledby="last-7-days-heading" class="flex flex-col gap-3">
	<h2 id="last-7-days-heading" class="font-display text-lg font-semibold">Last 7 days</h2>
	{#if summary === null}
		<p role="alert" class="text-muted-foreground">
			Couldn't load the last 7 days — check your connection, then reload.
		</p>
	{:else if !anything}
		<p class="text-muted-foreground">Nothing logged in the last 7 days.</p>
	{:else}
		<ul class="flex flex-col gap-2" aria-label="{dog.name}'s last 7 days">
			{#if practice}<li>{practice}</li>{/if}
			{#if plan}<li>{plan}</li>{/if}
			{#if outcomes.length > 0}
				<li class="flex flex-wrap items-center gap-x-2 gap-y-1">
					<span>How it went:</span>
					{#each outcomes as { outcome, count } (outcome)}
						<OutcomeBadge {outcome} {count} />
					{/each}
				</li>
			{/if}
			{#if events}<li>{events}</li>{/if}
		</ul>
		<a
			href="{resolve('/(app)/history')}?from={summary.from}"
			class="flex min-h-12 items-center gap-1 self-start font-bold text-primary"
			onclick={() => active.select(dog.id)}
		>
			See these days in History
			<Icon name="forward" size={20} />
		</a>
	{/if}
</section>
