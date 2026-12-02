<script lang="ts">
	// Every page: the styles, the connection banner, and the trail of pages visited, so a back link
	// leads where the person came from (ui.md §2.1). The trail lives here, not in the app shell, so
	// pages outside it (the terms and privacy policy, sign-in) keep it too: More → Terms → back
	// returns to More.
	import '../app.css';
	import { onMount, untrack } from 'svelte';
	import { afterNavigate, beforeNavigate, onNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import favicon from '#lib/assets/brand/favicon.svg';
	import { tabs } from '#lib/components/shell/nav.js';
	import StatusBanner from '#lib/components/shell/StatusBanner.svelte';
	import { sheets } from '#lib/navigation/sheets.js';
	import { setTrail, Trail } from '#lib/navigation/trail.svelte.js';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	// The tabs start the trail afresh.
	const roots = new Set<string>(tabs.map((tab) => resolve(tab.route)));
	const trail = setTrail(new Trail());
	const visit = (url: Pick<URL, 'pathname' | 'search'>, routeId: string | null) =>
		trail.arrive(url.pathname, url.pathname + url.search, routeId, roots.has(url.pathname));
	onMount(() => visit(page.url, page.route.id));
	// Before the new page renders, so its back link is right from the start; the title is still
	// the page being left. A sheet's shallow entry isn't a page, so it doesn't join the trail.
	onNavigate((navigation) => {
		if (!navigation.to || navigation.willUnload || navigation.shallow) return;
		trail.leave(document.title);
		visit(navigation.to.url, navigation.to.route.id);
	});

	// Back closes an open sheet (ui.md §5.7, lib/navigation/sheet-history.ts). The sheets take in
	// `page.state` on arriving at a page and when Back lands within it (a popstate), never when
	// `invalidateAll` empties it. A navigation away keeps a just-closed sheet's entry under it.
	let popped = false;
	onMount(() => {
		const pop = () => (popped = true);
		// Before anything else hears of it, so the sheet's closing doesn't go back over its entry.
		const follow = (event: MouseEvent) => {
			if (event.target instanceof Element && event.target.closest('[role="dialog"] a[href]'))
				sheets.following();
		};
		addEventListener('popstate', pop);
		addEventListener('click', follow, true);
		return () => {
			removeEventListener('popstate', pop);
			removeEventListener('click', follow, true);
		};
	});
	$effect(() => {
		const state = page.state;
		untrack(() => {
			if (!popped) return;
			popped = false;
			sheets.popped(state);
		});
	});
	afterNavigate(() => {
		popped = false;
		sheets.arrived(page.state);
	});
	beforeNavigate((navigation) => {
		if (!navigation.shallow) sheets.leaving(navigation.complete);
	});

	// The service worker's fallback pages say it themselves.
	const fallback = $derived(page.route.id?.startsWith('/(shell)') ?? false);
</script>

<svelte:head>
	<link rel="icon" href={favicon} type="image/svg+xml" />
</svelte:head>

{#if !fallback}<StatusBanner />{/if}
{@render children()}
