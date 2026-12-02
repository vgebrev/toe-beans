// The order a paged list is asked for (backlog P1-I, ui.md §5.1): newest first unless the page
// asks for oldest. The contracts hold the same list for the browser.
import type { ListOrder } from './ports/index.js';

export const LIST_ORDERS: readonly ListOrder[] = ['newest', 'oldest'];

export const ORDER_ERROR = 'Choose newest or oldest first.';

/** Newest when left out, null when it's neither. */
export function parseOrder(order: string | undefined): ListOrder | null {
	if (order === undefined) return 'newest';
	return (LIST_ORDERS as readonly string[]).includes(order) ? (order as ListOrder) : null;
}
