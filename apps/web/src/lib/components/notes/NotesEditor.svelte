<script lang="ts">
	// A notes field with a small toolbar for light Markdown (ui.md §4.6): bold, italic, bulleted
	// and numbered lists, and *Preview* to see it as it'll show. It stays a plain textarea, so
	// typing on a phone works as it always does; the buttons only add the markers, keep the
	// keyboard up, and go into the textarea's undo history. Enter in a list item starts the next.
	import { tick } from 'svelte';
	import Icon from '#lib/components/icon/Icon.svelte';
	import type { IconName } from '#lib/components/icon/icons.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Textarea } from '#lib/components/ui/textarea/index.js';
	import { continueList, toggleList, toggleWrap, type Edit } from '#lib/markdown/editing.js';
	import Notes from './Notes.svelte';

	interface Props {
		id: string;
		value: string;
		maxlength?: number;
		invalid?: boolean;
		describedby?: string;
		/** After each change, typed or from the toolbar. */
		oninput?: () => void;
	}

	let {
		id,
		value = $bindable(),
		maxlength,
		invalid = false,
		describedby,
		oninput
	}: Props = $props();

	let ref = $state<HTMLTextAreaElement | null>(null);
	let preview = $state(false);

	/**
	 * Replaces only the part that changed, through the browser's own text insertion where it
	 * has it, so Undo takes the change back; otherwise sets the text directly.
	 */
	async function apply(edit: Edit) {
		const el = ref;
		if (!el) return;
		const old = el.value;
		let head = 0;
		while (head < old.length && head < edit.value.length && old[head] === edit.value[head]) head++;
		let tail = 0;
		while (
			tail < old.length - head &&
			tail < edit.value.length - head &&
			old[old.length - 1 - tail] === edit.value[edit.value.length - 1 - tail]
		)
			tail++;
		const middle = edit.value.slice(head, edit.value.length - tail);
		el.focus();
		el.setSelectionRange(head, old.length - tail);
		const inserted =
			middle === ''
				? document.execCommand('delete')
				: document.execCommand('insertText', false, middle);
		if (!inserted || el.value !== edit.value) {
			el.value = edit.value;
			el.dispatchEvent(new Event('input', { bubbles: true }));
		}
		value = edit.value;
		await tick();
		el.setSelectionRange(edit.start, edit.end);
		oninput?.();
	}

	function format(action: (v: string, start: number, end: number) => Edit) {
		const el = ref;
		if (!el) return;
		void apply(action(el.value, el.selectionStart, el.selectionEnd));
	}

	function keydown(event: KeyboardEvent) {
		const el = ref;
		if (event.key !== 'Enter' || event.shiftKey || event.isComposing || !el) return;
		if (el.selectionStart !== el.selectionEnd) return;
		const edit = continueList(el.value, el.selectionStart);
		if (!edit) return;
		event.preventDefault();
		void apply(edit);
	}

	const tools: { label: string; icon: IconName; action: Parameters<typeof format>[0] }[] = [
		{ label: 'Bold', icon: 'bold', action: (v, s, e) => toggleWrap(v, s, e, '**') },
		{ label: 'Italic', icon: 'italic', action: (v, s, e) => toggleWrap(v, s, e, '_') },
		{ label: 'Bulleted list', icon: 'bullets', action: (v, s, e) => toggleList(v, s, e, 'bullet') },
		{ label: 'Numbered list', icon: 'numbers', action: (v, s, e) => toggleList(v, s, e, 'number') }
	];
</script>

<div class="flex flex-col gap-1">
	<div role="toolbar" aria-label="Formatting" aria-controls={id} class="flex items-center gap-1">
		{#each tools as tool (tool.label)}
			<Button
				type="button"
				variant="ghost"
				size="icon"
				aria-label={tool.label}
				disabled={preview}
				onpointerdown={(e: PointerEvent) => e.preventDefault()}
				onclick={() => format(tool.action)}
			>
				<Icon name={tool.icon} />
			</Button>
		{/each}
		<Button
			type="button"
			variant="ghost"
			class="ml-auto"
			aria-pressed={preview}
			onclick={() => (preview = !preview)}
		>
			<Icon name={preview ? 'edit' : 'preview'} />
			{preview ? 'Edit' : 'Preview'}
		</Button>
	</div>
	{#if preview}
		<div
			class="min-h-24 rounded-xl border border-dashed border-input px-4 py-3"
			aria-live="polite"
			aria-label="Preview"
			role="region"
		>
			{#if value.trim()}
				<Notes source={value} />
			{:else}
				<p class="text-muted-foreground">Nothing to preview yet.</p>
			{/if}
		</div>
	{:else}
		<Textarea
			{id}
			bind:ref
			class="min-h-24"
			{maxlength}
			bind:value
			oninput={() => oninput?.()}
			onkeydown={keydown}
			aria-invalid={invalid ? 'true' : undefined}
			aria-describedby={describedby}
		/>
	{/if}
</div>
