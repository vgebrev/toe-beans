<script lang="ts">
	// A goal's stage as a badge (ui.md §4.5, D52): its name with one, two or three pips filled, so
	// the stage is never told by colour alone. An ended goal shows how it ended instead.
	import type { Goal } from '@toe-beans/contracts';
	import Icon from '#lib/components/icon/Icon.svelte';
	import { stageLabels } from '#lib/goals/labels.js';

	interface Props {
		stage: Goal['stage'];
		ended?: Goal['ended'];
	}

	let { stage, ended }: Props = $props();
	const step = $derived(stageLabels[stage].step);
</script>

{#if ended}
	<span
		class="inline-flex max-w-full flex-wrap items-center gap-1 rounded-full border border-border px-2.5 py-0.5 text-sm font-bold text-muted-foreground"
	>
		<Icon name={ended.as === 'achieved' ? 'goal-achieved' : 'goal-set-aside'} size={16} />
		{ended.as === 'achieved' ? 'Achieved' : 'Set aside'}
	</span>
{:else}
	<span
		class="inline-flex max-w-full flex-wrap items-center gap-1.5 rounded-full bg-soft px-2.5 py-0.5 text-sm font-bold text-primary"
	>
		<span class="flex gap-0.5" aria-hidden="true">
			{#each [1, 2, 3] as pip (pip)}
				<span class={['size-2 rounded-full border border-primary', pip <= step ? 'bg-primary' : '']}
				></span>
			{/each}
		</span>
		{stageLabels[stage].label}
	</span>
{/if}
