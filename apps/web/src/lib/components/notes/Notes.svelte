<script lang="ts">
	// Notes a household wrote, shown as light Markdown (ui.md §4.6): line breaks as typed, bold,
	// italic, lists and links. `notesHtml` keeps raw HTML as text and links to the web only, so
	// it's safe to put on the page though someone else wrote it.
	import { notesHtml } from '#lib/markdown/notes.js';

	let { source, class: className = '' }: { source: string; class?: string } = $props();

	const html = $derived(notesHtml(source));
</script>

<!-- Escaped by notesHtml (lib/markdown/notes.ts), which its tests hold to that. -->
<div
	class={[
		'flex flex-col gap-3 break-words',
		'[&_a]:font-bold [&_a]:text-primary [&_a]:underline',
		'[&_ol]:list-decimal [&_ol]:pl-6 [&_ul]:list-disc [&_ul]:pl-6 [&_li]:mt-1',
		'[&_blockquote]:border-l-4 [&_blockquote]:border-border [&_blockquote]:pl-3',
		'[&_code]:rounded [&_code]:bg-soft [&_code]:px-1 [&_pre]:overflow-x-auto [&_pre]:whitespace-pre-wrap',
		className
	]}
>
	<!-- eslint-disable-next-line svelte/no-at-html-tags -->
	{@html html}
</div>
