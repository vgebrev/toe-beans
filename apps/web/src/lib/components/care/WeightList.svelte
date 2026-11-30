<script lang="ts">
	// A dog's weights as rows (ui.md §4.5, D51): kg, the day, how it compares with the one before
	// it in time, and the note. Each row opens the entry's sheet. The list comes in its section's
	// order; the comparison always looks back in time.
	import type { Weight } from '@toe-beans/contracts';
	import Icon from '#lib/components/icon/Icon.svelte';
	import { formatDate } from '#lib/planner/dates.js';
	import { formatKg, weightChange } from '#lib/care/records.js';

	interface Props {
		weights: readonly Weight[];
		/** Every entry, for the comparison with the one before; defaults to `weights`. */
		all?: readonly Weight[];
		today: string;
		/** For the inline script that shows a kept order before the app's code loads. */
		listKey?: string;
		onopen?: (weight: Weight) => void;
	}

	let { weights, all, today, listKey, onopen }: Props = $props();

	/** Each entry's predecessor in time: by day, then by when it was added (UUIDv7). */
	const before = $derived.by(() => {
		const chronological = (all ?? weights).toSorted((a, b) =>
			(a.date + a.id).localeCompare(b.date + b.id)
		);
		return new Map(chronological.map((w, i) => [w.id, chronological[i - 1]]));
	});
</script>

<ul data-list={listKey} class="flex flex-col gap-2" aria-label="Weights">
	{#each weights as weight (weight.id)}
		{@const prior = before.get(weight.id)}
		<li>
			<button
				type="button"
				class="flex w-full items-center justify-between gap-3 rounded-2xl border border-border px-4 py-3 text-left focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
				aria-haspopup="dialog"
				onclick={() => onopen?.(weight)}
			>
				<span class="flex min-w-0 flex-col">
					<span class="font-bold">{formatKg(weight.kg)}</span>
					<span class="text-sm text-muted-foreground">
						{formatDate(weight.date, undefined, undefined, today)}{#if prior}
							· {weightChange(weight.kg, prior.kg)}{/if}
					</span>
					{#if weight.note}<span class="text-sm break-words">{weight.note}</span>{/if}
				</span>
				<Icon name="edit" size={20} class="shrink-0 text-muted-foreground" />
			</button>
		</li>
	{/each}
</ul>
