<script lang="ts">
	// *Progress* on an exercise's page (ui.md §4.6, D52): a row for each current dog, its goal's
	// stage and where (opening the goal), or *Set a goal* with this exercise chosen. Named
	// *Progress*, not *Goals*, so it isn't read as the exercise's own *Goal* below it. An archived
	// exercise shows its goals and offers no new ones.
	import { resolve } from '$app/paths';
	import type { Dog, Goal } from '@toe-beans/contracts';
	import DogAvatar from '#lib/components/dogs/DogAvatar.svelte';
	import GoalSheet from '#lib/components/goals/GoalSheet.svelte';
	import GoalStageBadge from '#lib/components/goals/GoalStageBadge.svelte';
	import Icon from '#lib/components/icon/Icon.svelte';
	import { Button } from '#lib/components/ui/button/index.js';

	interface Props {
		exercise: { id: string; title: string; archived?: boolean };
		/** The household's current dogs. */
		dogs: Dog[];
		/** Every dog's goal for the exercise; null when they couldn't be loaded. */
		goals: Goal[] | null;
		onfinished: (message: string) => void | Promise<void>;
	}

	let { exercise, dogs, goals, onfinished }: Props = $props();

	const goalOf = (dog: Dog) => goals?.find((g) => g.dog.id === dog.id);

	let sheetOpen = $state(false);
	let round = $state(0);
	let forDog = $state<Dog | null>(null);
	function setGoal(dog: Dog) {
		forDog = dog;
		round++;
		sheetOpen = true;
	}
</script>

{#if dogs.length > 0 && goals !== null && (!exercise.archived || goals.length > 0)}
	<section
		aria-labelledby="progress"
		class="flex flex-col gap-2 rounded-2xl border border-border bg-soft px-4 py-3"
	>
		<h2 id="progress" class="text-lg font-extrabold">Progress</h2>
		<ul class="flex flex-col gap-1">
			{#each dogs as dog (dog.id)}
				{@const goal = goalOf(dog)}
				{#if goal || !exercise.archived}
					<li>
						{#if goal}
							<a
								href={resolve('/(app)/goals/[id]', { id: goal.id })}
								class="flex min-h-12 flex-col gap-1 py-1"
							>
								<span class="flex items-center gap-3">
									<DogAvatar {dog} size={32} />
									<span class="min-w-0 flex-1 font-bold break-words">{dog.name}</span>
									<Icon name="forward" size={20} class="shrink-0 text-muted-foreground" />
								</span>
								<span><GoalStageBadge stage={goal.stage} ended={goal.ended} /></span>
								{#if goal.context}<span class="text-sm break-words">{goal.context}</span>{/if}
							</a>
						{:else}
							<div class="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1 py-1">
								<DogAvatar {dog} size={32} />
								<span class="min-w-0 flex-1 font-bold break-words">{dog.name}</span>
								<Button
									variant="outline"
									class="h-auto min-h-12 max-w-full whitespace-normal"
									aria-haspopup="dialog"
									aria-label="Set a goal for {dog.name}"
									onclick={() => setGoal(dog)}
								>
									<Icon name="goal" />
									Set a goal
								</Button>
							</div>
						{/if}
					</li>
				{/if}
			{/each}
		</ul>
	</section>
{/if}

{#key round}
	{#if forDog}
		<GoalSheet
			bind:open={sheetOpen}
			dog={forDog}
			exercise={{ id: exercise.id, title: exercise.title }}
			{onfinished}
		/>
	{/if}
{/key}
