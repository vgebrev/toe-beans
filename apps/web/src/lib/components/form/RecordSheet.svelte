<script lang="ts" generics="T extends { id: string; etag: string }">
	// A bottom sheet that adds, edits and deletes one simple record (ui.md §5.2, §5.3), for the
	// care records and contacts (D51): what the cue sheet does, with the fields as its children.
	// Nothing typed is lost on a failure; a change made elsewhere is never overwritten without
	// asking (*See their version*, and *Overwrite with mine* as these are simple records); a
	// record deleted elsewhere can be added again; deleting is confirmed in the same sheet,
	// naming the record. The caller owns the fields and their messages.
	import type { Snippet } from 'svelte';
	import { untrack } from 'svelte';
	import Icon from '#lib/components/icon/Icon.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Sheet from '#lib/components/ui/sheet/index.js';
	import { type ApiError, type ApiResult, problemStatus } from '#lib/api-client/index.js';
	import { revealErrors } from '#lib/forms/reveal-errors.js';

	interface Props {
		open: boolean;
		/** The record being edited; adding a new one without it. */
		record: T | null;
		title: string;
		description?: string;
		/** The submit button's words: "Add weight", "Save weight". */
		submitLabel: string;
		/** "this contact", for "Someone deleted this contact a moment ago." */
		noun: string;
		/** The delete step, for a record that can be deleted. */
		deleting?: { title: string; description: string; label: string; action: string } | null;
		/** Whether the form differs from `base`; adding always counts as a change. */
		changed: (base: T | null) => boolean;
		/** Checks the fields on the device, setting their messages. */
		check: () => boolean;
		save: (base: T | null) => Promise<ApiResult<T>>;
		latest: (id: string) => Promise<ApiResult<T>>;
		remove?: (base: T) => Promise<ApiResult<undefined>>;
		/** Fills the form from the newer version saved elsewhere. */
		load: (theirs: T) => void;
		/** Shows the API's field messages; false when none was for a field on the form. */
		showFieldErrors: (fields: Record<string, string[]>) => boolean;
		/** Who saved the newer version: "Alex", or "Someone" when the record doesn't say. */
		whoChanged: (theirs: T) => string;
		saved: (record: T, edited: boolean) => string;
		deleted: (base: T) => string;
		/** Once something was saved or deleted, with what to say about it. The sheet has closed. */
		onfinished: (message: string) => void | Promise<void>;
		/** Opening a record to read it shouldn't raise the keyboard; adding one starts typing. */
		focusOnOpen?: boolean;
		children: Snippet;
	}

	let {
		open = $bindable(),
		record,
		title,
		description,
		submitLabel,
		noun,
		deleting = null,
		changed,
		check,
		save: send,
		latest,
		remove: sendDelete,
		load,
		showFieldErrors,
		whoChanged,
		saved,
		deleted,
		onfinished,
		focusOnOpen,
		children
	}: Props = $props();

	// The sheet is remounted for each record, so it starts from the one it was given. `base` is the
	// version an edit is based on: null when adding, or after the record was deleted elsewhere.
	const initial = untrack(() => record);
	let base = $state<T | null>(initial);
	let view = $state<'form' | 'confirm-delete'>('form');
	let status = $state<
		'idle' | 'saving' | 'unchanged' | 'failed' | 'signed-out' | 'conflict' | 'gone' | 'theirs'
	>('idle');
	/** A message from the API that no field on the form shows. */
	let message = $state<string | null>(null);
	let theirs = $state<T | null>(null);
	const busy = $derived(status === 'saving');

	async function finish(text: string) {
		open = false;
		await onfinished(text);
	}

	async function save(event?: SubmitEvent) {
		event?.preventDefault();
		message = null;
		if (busy || !check()) return;
		if (!changed(base) && status !== 'conflict') {
			status = 'unchanged';
			return;
		}
		status = 'saving';
		const editing = base !== null;
		const result = await send(base);
		if (result.ok) {
			status = 'idle';
			await finish(saved(result.data, editing));
			return;
		}
		await failed(result.error);
	}

	async function failed(error: ApiError) {
		if (error.kind === 'problem') {
			const { status: code, errors: fields, detail, title: problemTitle } = error.problem;
			// 409: the save clashes with what's there, such as a goal the dog already has (D52).
			if (code === 400 || code === 409) {
				if (!fields || !showFieldErrors(fields)) message = detail ?? problemTitle;
				status = 'idle';
				return;
			}
			if (code === 401) {
				status = 'signed-out';
				return;
			}
			if (code === 404 && base) {
				status = 'gone';
				return;
			}
			if (code === 412 && base) return conflicted();
		}
		status = 'failed';
	}

	/** Fetches the newer version, so the conflict can say who changed it and show theirs. */
	async function conflicted() {
		const newer = await latest(base!.id);
		if (newer.ok) {
			theirs = newer.data;
			status = 'conflict';
			return;
		}
		status = problemStatus(newer.error) === 404 ? 'gone' : 'failed';
	}

	function seeTheirs() {
		if (!theirs) return;
		base = theirs;
		load(theirs);
		theirs = null;
		view = 'form';
		status = 'theirs';
	}

	async function overwrite() {
		if (!theirs) return;
		base = theirs;
		theirs = null;
		await save();
	}

	/** It was deleted elsewhere: what's typed becomes a new record. */
	async function addAgain() {
		base = null;
		await save();
	}

	async function remove() {
		if (busy || !base || !sendDelete) return;
		status = 'saving';
		const result = await sendDelete(base);
		if (result.ok) {
			status = 'idle';
			await finish(deleted(base));
			return;
		}
		const code = problemStatus(result.error);
		if (code === 404) return finish(deleted(base));
		if (code === 412) return conflicted();
		if (code === 401) {
			status = 'signed-out';
			return;
		}
		status = 'failed';
	}

	/** Typing after "nothing's changed" or after taking their version starts afresh. */
	function edited() {
		message = null;
		if (status === 'unchanged' || status === 'theirs') status = 'idle';
	}
</script>

{#snippet alerts()}
	{#if message}
		<p role="alert" class="rounded-2xl border border-border bg-soft px-4 py-3 text-base">
			{message}
		</p>
	{/if}
	{#if status === 'failed'}
		<p role="alert" class="rounded-2xl border border-border bg-soft px-4 py-3 text-base">
			{view === 'form' ? "Couldn't save" : "Couldn't delete"} — check your connection.
		</p>
	{:else if status === 'signed-out'}
		<p role="alert" class="rounded-2xl border border-border bg-soft px-4 py-3 text-base">
			You've been signed out. Sign in again, then try again.
		</p>
	{:else if status === 'gone'}
		<div
			role="alert"
			class="flex flex-col gap-3 rounded-2xl border border-border bg-soft px-4 py-3 text-base"
		>
			<p>Someone deleted {noun} a moment ago.</p>
			{#if view === 'form'}
				<Button type="button" variant="outline" onclick={addAgain}>Add it again</Button>
			{/if}
		</div>
	{:else if status === 'conflict' && theirs}
		<div
			role="alert"
			class="flex flex-col gap-3 rounded-2xl border border-border bg-soft px-4 py-3 text-base"
		>
			<p>
				{whoChanged(theirs)} changed this a moment ago{view === 'form'
					? ''
					: ', so nothing was deleted'}.
			</p>
			<div class="flex flex-wrap gap-2">
				<Button type="button" variant="outline" onclick={seeTheirs}>See their version</Button>
				{#if view === 'form'}
					<Button type="button" onclick={overwrite}>Overwrite with mine</Button>
				{/if}
			</div>
		</div>
	{/if}
{/snippet}

<Sheet.Root bind:open>
	<Sheet.Content
		side="bottom"
		onOpenAutoFocus={(e) => {
			if (!(focusOnOpen ?? !initial)) e.preventDefault();
		}}
		class="mx-auto flex max-h-[92dvh] max-w-xl flex-col gap-4 overflow-y-auto px-4 pt-6 pb-0"
	>
		{#if view === 'confirm-delete' && base && deleting}
			<Sheet.Header class="p-0 pr-12 text-left">
				<Sheet.Title class="font-display text-xl font-semibold">{deleting.title}</Sheet.Title>
				<Sheet.Description class="text-base">{deleting.description}</Sheet.Description>
			</Sheet.Header>
			<div class="flex flex-col gap-4 pb-4">
				{@render alerts()}
				{#if status !== 'gone'}
					<Button
						variant="destructive"
						class="w-full"
						disabled={busy || status === 'conflict'}
						onclick={remove}
					>
						{#if busy}
							<Icon name="saving" class="animate-spin" />
							Deleting…
						{:else if status === 'failed'}
							Retry
						{:else}
							{deleting.action}
						{/if}
					</Button>
				{/if}
			</div>
		{:else}
			<Sheet.Header class="p-0 pr-12 text-left">
				<Sheet.Title class="font-display text-xl font-semibold">{title}</Sheet.Title>
				{#if description}
					<Sheet.Description class="text-base">{description}</Sheet.Description>
				{/if}
			</Sheet.Header>
			<form
				class="flex flex-col gap-5"
				onsubmit={save}
				oninput={edited}
				novalidate
				{@attach revealErrors}
			>
				{#if status === 'theirs' && base}
					<p aria-live="polite" class="rounded-2xl border border-border bg-soft px-4 py-3">
						This is {whoChanged(base)}'s version. Change it and save, or close to keep it.
					</p>
				{/if}
				{@render children()}

				{#if initial && base && deleting && sendDelete}
					<Button
						type="button"
						variant="ghost"
						class="self-start text-destructive"
						onclick={() => {
							status = 'idle';
							message = null;
							view = 'confirm-delete';
						}}
					>
						<Icon name="delete" />
						{deleting.label}
					</Button>
				{/if}

				<div class="sticky bottom-0 -mt-1 flex flex-col gap-3 bg-popover pt-3 pb-4">
					{@render alerts()}
					<Button
						type="submit"
						class="w-full"
						disabled={busy || status === 'conflict' || status === 'gone'}
					>
						{#if busy}
							<Icon name="saving" class="animate-spin" />
							Saving…
						{:else if status === 'failed'}
							Retry
						{:else}
							{submitLabel}
						{/if}
					</Button>
					<p aria-live="polite" class="text-sm text-muted-foreground empty:hidden">
						{status === 'unchanged' ? "Nothing's changed, so there's nothing to save." : ''}
					</p>
				</div>
			</form>
		{/if}
	</Sheet.Content>
</Sheet.Root>
