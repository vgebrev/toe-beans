// One order for lists (ui.md §5.1, backlog P1-I): what's ahead runs soonest first, what's past
// newest first, and each section's header has a button that turns it round. The choice is per
// section and per device, kept in localStorage like the theme, never on the server.
//
// A list that arrives whole (Today, Plan's day, Care's ahead lists, a task's history) is put in
// order here. A paged list (History, Care's *Done and cancelled*) passes `order` to the API, so
// the database sorts it and *Load more* carries on in the same order.
import { onMount } from 'svelte';
import type { ListOrder } from '@toe-beans/contracts';

/** What a section lists: things still to come, or things done. */
export type ListKind = 'ahead' | 'past';

/** Also read by the inline script in src/app.html, before first paint. */
export const ORDER_STORAGE_PREFIX = 'toe-beans:order:';
const PREFIX = ORDER_STORAGE_PREFIX;

/**
 * Set on <html> once the app's code has put every list in the device's order: from then on the
 * inline script's reversing styles stand down (ui.md §5.6).
 */
export const ORDERS_LIVE_ATTRIBUTE = 'data-orders-live';

/** The rule: ahead soonest first, past newest first. */
export const defaultOrder = (kind: ListKind): ListOrder => (kind === 'ahead' ? 'oldest' : 'newest');

/** What the button says it will do: the order it switches to (ui.md §5.1). */
export function switchLabel(kind: ListKind, order: ListOrder): string {
	if (kind === 'ahead') return order === 'oldest' ? 'Show latest first' : 'Show soonest first';
	return order === 'newest' ? 'Show oldest first' : 'Show newest first';
}

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem' | 'removeItem'>;

function defaultStorage(): Storage | undefined {
	try {
		return globalThis.localStorage;
	} catch {
		return undefined;
	}
}

/** The stored order, or the rule's when there's none, it's unreadable or it's unknown. */
export function readOrder(key: string, kind: ListKind, storage = defaultStorage()): ListOrder {
	try {
		const value = storage?.getItem(PREFIX + key);
		return value === 'newest' || value === 'oldest' ? value : defaultOrder(kind);
	} catch {
		return defaultOrder(kind);
	}
}

/** Stores the order; the rule's own is removed, so a section back on it follows the rule. */
export function saveOrder(
	key: string,
	kind: ListKind,
	order: ListOrder,
	storage = defaultStorage()
): void {
	try {
		if (order === defaultOrder(kind)) storage?.removeItem(PREFIX + key);
		else storage?.setItem(PREFIX + key, order);
	} catch {
		// Not kept, but it holds until the page reloads.
	}
}

/**
 * The list by `at`, earliest first for `oldest` and the exact reverse for `newest`. `at` is a
 * time in milliseconds or a string that sorts as one (an ISO date and time).
 */
export function inOrder<T>(
	list: readonly T[],
	order: ListOrder,
	at: (item: T) => number | string
): T[] {
	const sorted = list.toSorted((a, b) => {
		const x = at(a);
		const y = at(b);
		return x < y ? -1 : x > y ? 1 : 0;
	});
	return order === 'oldest' ? sorted : sorted.reverse();
}

/** One section's order, read from the device once the page is in the browser. */
export class SectionOrder {
	readonly key: string;
	readonly kind: ListKind;
	#order = $state<ListOrder>('newest');

	constructor(key: string, kind: ListKind) {
		this.key = key;
		this.kind = kind;
		this.#order = defaultOrder(kind);
	}

	get order(): ListOrder {
		return this.#order;
	}

	/** What the button says. */
	get label(): string {
		return switchLabel(this.kind, this.#order);
	}

	restore() {
		this.#order = readOrder(this.key, this.kind);
	}

	toggle() {
		this.#order = this.#order === 'newest' ? 'oldest' : 'newest';
		saveOrder(this.key, this.kind, this.#order);
	}

	/** A whole list in this section's order. */
	sort<T>(list: readonly T[], at: (item: T) => number | string): T[] {
		return inOrder(list, this.#order, at);
	}
}

// Whether the server-rendered page has been hydrated: from then on a page is built in the
// browser, where the device's order can be read straight away.
let hydrated = false;

/**
 * A section's order for a component. A page built in the browser starts in the device's order,
 * so History's kept list (§4.4) matches its key. The server-rendered first page is sent in the
 * rule's, as the server can't see the device; the inline script in src/app.html shows it in the
 * device's from the first paint (a list with `data-list`, a button with `data-sort`), and once
 * mounted the page takes over in the same order. Call while the component initialises.
 */
export function sectionOrder(key: string, kind: ListKind): SectionOrder {
	const section = new SectionOrder(key, kind);
	if (hydrated) section.restore();
	else
		onMount(() => {
			hydrated = true;
			section.restore();
			// The lists re-render in this order before the next paint, so the styles that showed
			// them reversed until now can go in the same frame.
			document.documentElement.setAttribute(ORDERS_LIVE_ATTRIBUTE, '');
		});
	return section;
}
