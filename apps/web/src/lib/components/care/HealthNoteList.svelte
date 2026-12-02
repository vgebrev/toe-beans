<script lang="ts">
	// A dog's dated health notes as cards (ui.md §4.5, D51): the day and the text, clamped to a few
	// lines where the profile shows the latest. Each card opens the note's sheet.
	import type { HealthNote } from '@toe-beans/contracts';
	import Icon from '#lib/components/icon/Icon.svelte';
	import { formatDate } from '#lib/planner/dates.js';

	interface Props {
		notes: readonly HealthNote[];
		today: string;
		/** Clamp each note to three lines, for the profile. */
		clamp?: boolean;
		listKey?: string;
		onopen?: (note: HealthNote) => void;
	}

	let { notes, today, clamp = false, listKey, onopen }: Props = $props();
</script>

<ul data-list={listKey} class="flex flex-col gap-2" aria-label="Health notes">
	{#each notes as note (note.id)}
		<li>
			<button
				type="button"
				class="flex w-full flex-col gap-1 rounded-2xl border border-border px-4 py-3 text-left focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
				aria-haspopup="dialog"
				onclick={() => onopen?.(note)}
			>
				<span class="flex items-center justify-between gap-3">
					<span class="text-sm font-bold">
						{formatDate(note.date, undefined, undefined, today)}
					</span>
					<Icon name="edit" size={20} class="shrink-0 text-muted-foreground" />
				</span>
				<span class={['break-words whitespace-pre-line', clamp && 'line-clamp-3']}>
					{note.text}
				</span>
				<span class="text-sm text-muted-foreground">
					{note.recordedBy === note.updatedBy
						? `By ${note.recordedBy}`
						: `By ${note.recordedBy}, changed by ${note.updatedBy}`}
				</span>
			</button>
		</li>
	{/each}
</ul>
