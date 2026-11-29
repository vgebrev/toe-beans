<script lang="ts">
	// Adding or editing one of the household's own exercises in a bottom sheet (ui.md J4, §4.6,
	// architecture D49): just a name to start, with a skill area and how the household does it
	// if they like. Saving follows §5.2 as the cue sheet does: nothing typed is lost on a failure,
	// and a change made elsewhere is never overwritten without asking. A name the household or
	// the library already has is a field error that points at the existing one.
	import { untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import {
		limits,
		OwnExercise,
		type ExerciseSummary,
		type OwnExerciseSummary,
		type SkillArea
	} from '@toe-beans/contracts';
	import NativeSelect from '#lib/components/form/NativeSelect.svelte';
	import Icon from '#lib/components/icon/Icon.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Label } from '#lib/components/ui/label/index.js';
	import * as Sheet from '#lib/components/ui/sheet/index.js';
	import { Textarea } from '#lib/components/ui/textarea/index.js';
	import { type ApiError, createApiClient, problemStatus } from '#lib/api-client/index.js';
	import { sameName, type Pickable } from '#lib/exercises/catalogue.js';
	import { skillAreaLabels, skillAreas } from '#lib/exercises/skill-areas.js';
	import { revealErrors } from '#lib/forms/reveal-errors.js';

	interface Props {
		open: boolean;
		/** The exercise being edited; adding a new one without it. */
		exercise?: OwnExercise | null;
		/** The name to start with when adding, such as what a search didn't find. */
		title?: string;
		/** Every exercise the household has, to point at the one a clashing name belongs to. */
		library: readonly ExerciseSummary[];
		own: readonly OwnExerciseSummary[];
		/** Once saved, with what to say about it. The sheet has closed. */
		onsaved: (exercise: OwnExercise, message: string) => void | Promise<void>;
		/** Offered beside a clashing name, to choose that exercise instead; a link to it without. */
		onexisting?: (exercise: Pickable) => void;
	}

	let {
		open = $bindable(),
		exercise = null,
		title = '',
		library,
		own,
		onsaved,
		onexisting
	}: Props = $props();

	const api = createApiClient((input, init) => fetch(input, init));

	type Fields = { title: string; skillArea: SkillArea | ''; notes: string };
	const fieldsOf = (e: OwnExercise | null, startTitle = ''): Fields => ({
		title: e?.title ?? startTitle,
		skillArea: e?.skillArea ?? '',
		notes: e?.notes ?? ''
	});

	// The sheet is remounted for each opening, so it starts from what it was given. `base` is the
	// version an edit is based on: null when adding, or after it was deleted elsewhere.
	const initial = untrack(() => exercise);
	let base = $state<OwnExercise | null>(initial);
	let values = $state(
		fieldsOf(
			initial,
			untrack(() => title.trim())
		)
	);
	let status = $state<
		'idle' | 'saving' | 'unchanged' | 'failed' | 'signed-out' | 'conflict' | 'gone' | 'theirs'
	>('idle');
	let theirs = $state<OwnExercise | null>(null);
	let errors = $state<Partial<Record<keyof Fields, string>>>({});
	/** The exercise a refused name belongs to. */
	let clash = $state<Pickable | null>(null);

	const trimmed = (f: Fields): Fields => ({ ...f, title: f.title.trim(), notes: f.notes.trim() });
	const changed = $derived(
		base === null || JSON.stringify(trimmed(values)) !== JSON.stringify(fieldsOf(base))
	);
	const busy = $derived(status === 'saving');

	function check(): boolean {
		const next: Partial<Record<keyof Fields, string>> = {};
		if (values.title.trim() === '') next.title = 'Enter a name.';
		errors = next;
		clash = null;
		return Object.keys(next).length === 0;
	}

	const body = () => ({
		title: values.title,
		skillArea: values.skillArea === '' ? null : values.skillArea,
		notes: values.notes.trim() === '' ? null : values.notes
	});

	async function finish(saved: OwnExercise, message: string) {
		open = false;
		await onsaved(saved, message);
	}

	async function save(event?: SubmitEvent) {
		event?.preventDefault();
		if (busy || !check()) return;
		if (!changed && status !== 'conflict') {
			status = 'unchanged';
			return;
		}
		status = 'saving';
		const result = base
			? await api.send('PATCH', `/exercises/${base.id}`, {
					body: body(),
					ifMatch: base.etag,
					schema: OwnExercise
				})
			: await api.send('POST', '/exercises', { body: body(), schema: OwnExercise });
		if (result.ok) {
			status = 'idle';
			await finish(
				result.data,
				base ? `Saved “${result.data.title}”.` : `Added “${result.data.title}”.`
			);
			return;
		}
		await failed(result.error);
	}

	async function failed(error: ApiError) {
		if (error.kind === 'problem') {
			const { status: code, errors: fields } = error.problem;
			if (code === 400) {
				errors = fields
					? {
							title: fields['title']?.[0],
							skillArea: fields['skillArea']?.[0],
							notes: fields['notes']?.[0]
						}
					: { title: error.problem.detail ?? error.problem.title };
				clash = errors.title ? (sameName(values.title, library, own, base?.id) ?? null) : null;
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

	async function conflicted() {
		const latest = await api.get(`/exercises/${base!.id}`, OwnExercise);
		if (latest.ok) {
			theirs = latest.data;
			status = 'conflict';
			return;
		}
		status = problemStatus(latest.error) === 404 ? 'gone' : 'failed';
	}

	function seeTheirs() {
		if (!theirs) return;
		base = theirs;
		values = fieldsOf(theirs);
		errors = {};
		theirs = null;
		status = 'theirs';
	}

	async function overwrite() {
		if (!theirs) return;
		base = theirs;
		theirs = null;
		await save();
	}

	/** It was deleted elsewhere: what's typed becomes a new exercise. */
	async function addAgain() {
		base = null;
		await save();
	}

	function edited(field: keyof Fields) {
		return () => {
			errors = { ...errors, [field]: undefined };
			if (field === 'title') clash = null;
			if (status === 'unchanged' || status === 'theirs') status = 'idle';
		};
	}
	const describedBy = (field: keyof Fields, hint?: string) =>
		errors[field] ? `own-exercise-${field}-error` : hint;
</script>

{#snippet alerts()}
	{#if status === 'failed'}
		<p role="alert" class="rounded-2xl border border-border bg-soft px-4 py-3 text-base">
			Couldn't save — check your connection.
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
			<p>Someone deleted this exercise a moment ago.</p>
			<Button type="button" variant="outline" onclick={addAgain}>Add it again</Button>
		</div>
	{:else if status === 'conflict' && theirs}
		<div
			role="alert"
			class="flex flex-col gap-3 rounded-2xl border border-border bg-soft px-4 py-3 text-base"
		>
			<p>{theirs.updatedBy} changed this a moment ago.</p>
			<div class="flex flex-wrap gap-2">
				<Button type="button" variant="outline" onclick={seeTheirs}>See their version</Button>
				<Button type="button" onclick={overwrite}>Overwrite with mine</Button>
			</div>
		</div>
	{/if}
{/snippet}

<Sheet.Root bind:open>
	<!-- Editing starts with the keyboard down; adding starts typing. -->
	<Sheet.Content
		side="bottom"
		onOpenAutoFocus={(e) => {
			if (initial) e.preventDefault();
		}}
		class="mx-auto flex max-h-[92dvh] max-w-xl flex-col gap-4 overflow-y-auto px-4 pt-6 pb-0"
	>
		<Sheet.Header class="p-0 pr-12 text-left">
			<Sheet.Title class="font-display text-xl font-semibold">
				{initial ? 'Edit exercise' : 'Add your own exercise'}
			</Sheet.Title>
			<Sheet.Description class="text-base">
				For training the library doesn't have. Only your household sees it.
			</Sheet.Description>
		</Sheet.Header>
		<form class="flex flex-col gap-5" onsubmit={save} novalidate {@attach revealErrors}>
			{#if status === 'theirs' && base}
				<p aria-live="polite" class="rounded-2xl border border-border bg-soft px-4 py-3">
					This is {base.updatedBy}'s version. Change it and save, or close to keep it.
				</p>
			{/if}

			<div class="flex flex-col gap-2">
				<Label for="own-exercise-title" class="font-bold">Name</Label>
				<Input
					id="own-exercise-title"
					autocomplete="off"
					maxlength={limits.exerciseTitle}
					bind:value={values.title}
					oninput={edited('title')}
					aria-invalid={errors.title ? 'true' : undefined}
					aria-describedby={describedBy('title', 'own-exercise-title-hint')}
				/>
				{#if errors.title}
					<div id="own-exercise-title-error" class="flex flex-col gap-1">
						<p class="text-sm text-destructive">{errors.title}</p>
						{#if clash}
							{@const existing = clash}
							{#if onexisting}
								<Button
									type="button"
									variant="outline"
									class="self-start"
									onclick={() => {
										open = false;
										onexisting(existing);
									}}
								>
									Choose “{existing.title}” instead
								</Button>
							{:else}
								<a
									href={resolve('/(app)/library/[id]', { id: existing.id })}
									class="flex min-h-12 items-center self-start font-bold text-primary underline"
								>
									See “{existing.title}”
								</a>
							{/if}
						{/if}
					</div>
				{:else}
					<p id="own-exercise-title-hint" class="text-sm text-muted-foreground">
						What you call it, like Stop at the kerb.
					</p>
				{/if}
			</div>

			<div class="flex flex-col gap-2">
				<Label for="own-exercise-area" class="font-bold">
					Skill area <span class="font-normal text-muted-foreground">(optional)</span>
				</Label>
				<NativeSelect
					id="own-exercise-area"
					bind:value={values.skillArea}
					onchange={edited('skillArea')}
					aria-invalid={errors.skillArea ? 'true' : undefined}
					aria-describedby={describedBy('skillArea')}
				>
					<option value="">None</option>
					{#each skillAreas as area (area)}
						<option value={area}>{skillAreaLabels[area]}</option>
					{/each}
				</NativeSelect>
				{#if errors.skillArea}
					<p id="own-exercise-skillArea-error" class="text-sm text-destructive">
						{errors.skillArea}
					</p>
				{/if}
			</div>

			<div class="flex flex-col gap-2">
				<Label for="own-exercise-notes" class="font-bold">
					How you do it <span class="font-normal text-muted-foreground">(optional)</span>
				</Label>
				<Textarea
					id="own-exercise-notes"
					class="min-h-24"
					maxlength={limits.exerciseNotes}
					bind:value={values.notes}
					oninput={edited('notes')}
					aria-invalid={errors.notes ? 'true' : undefined}
					aria-describedby={describedBy('notes')}
				/>
				{#if errors.notes}
					<p id="own-exercise-notes-error" class="text-sm text-destructive">{errors.notes}</p>
				{/if}
			</div>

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
						{initial ? 'Save exercise' : 'Add exercise'}
					{/if}
				</Button>
				<p aria-live="polite" class="text-sm text-muted-foreground empty:hidden">
					{status === 'unchanged' ? "Nothing's changed, so there's nothing to save." : ''}
				</p>
			</div>
		</form>
	</Sheet.Content>
</Sheet.Root>
