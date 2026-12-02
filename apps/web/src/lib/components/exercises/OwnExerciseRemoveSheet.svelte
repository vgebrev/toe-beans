<script lang="ts">
	// Removing one of the household's own exercises (ui.md §4.6, §5.3, architecture D49): one that
	// nothing has planned, logged or made a goal of (D52) is deleted, confirmed by name; once used it's archived instead,
	// and the sheet says what that keeps and what it ends. A change made meanwhile stops it.
	import type { OwnExercise } from '@toe-beans/contracts';
	import Icon from '#lib/components/icon/Icon.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Sheet from '#lib/components/ui/sheet/index.js';
	import { createApiClient, problemStatus } from '#lib/api-client/index.js';

	interface Props {
		open: boolean;
		exercise: OwnExercise;
		/** Once it's gone or archived, with what to say. The sheet has closed. */
		onfinished: (outcome: 'deleted' | 'archived', message: string) => void | Promise<void>;
		/** After a change elsewhere, to load the latest before trying again. */
		onstale: () => void | Promise<void>;
	}

	let { open = $bindable(), exercise, onfinished, onstale }: Props = $props();

	const api = createApiClient((input, init) => fetch(input, init));
	const deleting = $derived(!exercise.usage.used);
	let status = $state<'idle' | 'busy' | 'failed' | 'signed-out' | 'stale' | 'used'>('idle');

	const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
	const consequences = $derived.by(() => {
		const { logs, planned } = exercise.usage;
		const kept =
			logs > 0
				? `Its ${count(logs, 'logged session stays', 'logged sessions stay')} in History.`
				: 'Anything that names it keeps its name.';
		const ended =
			planned > 0
				? `Its series ends and ${count(planned, 'planned session is', 'planned sessions are')} cancelled.`
				: 'Nothing planned is left to cancel.';
		return `${kept} ${ended}`;
	});

	async function confirm() {
		if (status === 'busy') return;
		status = 'busy';
		const result = deleting
			? await api.send('DELETE', `/exercises/${exercise.id}`, { ifMatch: exercise.etag })
			: await api.send('PATCH', `/exercises/${exercise.id}`, {
					body: { archived: true },
					ifMatch: exercise.etag
				});
		if (result.ok) {
			status = 'idle';
			open = false;
			await onfinished(
				deleting ? 'deleted' : 'archived',
				deleting ? `Deleted “${exercise.title}”.` : `Archived “${exercise.title}”.`
			);
			return;
		}
		const code = problemStatus(result.error);
		if (code === 404 && deleting) {
			open = false;
			await onfinished('deleted', `“${exercise.title}” was already deleted.`);
			return;
		}
		status =
			code === 409 ? 'used' : code === 412 ? 'stale' : code === 401 ? 'signed-out' : 'failed';
	}

	async function reload() {
		open = false;
		await onstale();
	}
</script>

<Sheet.Root bind:open>
	<Sheet.Content
		side="bottom"
		class="mx-auto flex max-h-[92dvh] max-w-xl flex-col gap-4 overflow-y-auto px-4 pt-6 pb-4"
	>
		<Sheet.Header class="p-0 pr-12 text-left">
			<Sheet.Title class="font-display text-xl font-semibold break-words">
				{deleting ? 'Delete' : 'Archive'} “{exercise.title}”?
			</Sheet.Title>
			<Sheet.Description class="text-base">
				{#if deleting}
					Nothing has planned, logged or made a goal of it, so it goes for everyone in your
					household.
				{:else}
					{consequences} It leaves the picker and the library, and you can bring it back.
				{/if}
			</Sheet.Description>
		</Sheet.Header>
		{#if status === 'failed'}
			<p role="alert" class="rounded-2xl border border-border bg-soft px-4 py-3">
				Couldn't {deleting ? 'delete' : 'archive'} — check your connection.
			</p>
		{:else if status === 'signed-out'}
			<p role="alert" class="rounded-2xl border border-border bg-soft px-4 py-3">
				You've been signed out. Sign in again, then try again.
			</p>
		{:else if status === 'stale' || status === 'used'}
			<div
				role="alert"
				class="flex flex-col gap-3 rounded-2xl border border-border bg-soft px-4 py-3"
			>
				<p>
					{status === 'used'
						? 'Someone planned, logged or set a goal for it a moment ago, so it can only be archived now.'
						: `Someone changed it a moment ago, so it wasn't ${deleting ? 'deleted' : 'archived'}.`}
				</p>
				<Button type="button" variant="outline" onclick={reload}>See the latest</Button>
			</div>
		{/if}
		{#if status !== 'stale' && status !== 'used'}
			<Button
				variant={deleting ? 'destructive' : 'default'}
				class="w-full"
				disabled={status === 'busy'}
				onclick={confirm}
			>
				{#if status === 'busy'}
					<Icon name="saving" class="animate-spin" />
					{deleting ? 'Deleting…' : 'Archiving…'}
				{:else if status === 'failed'}
					Retry
				{:else}
					{deleting ? 'Delete' : 'Archive'} “{exercise.title}”
				{/if}
			</Button>
		{/if}
	</Sheet.Content>
</Sheet.Root>
