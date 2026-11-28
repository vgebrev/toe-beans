// What History's timeline asks each source for (architecture §5.1 read models, FR-09): one page,
// newest first unless asked for oldest first, ordered by when it happened and then by ID, so a
// cursor never skips or repeats an entry that shares its time with another.
import type { Id } from '../../domain/id.js';

/** Which end of a paged list comes first (ui.md §5.1, backlog P1-I). Newest is the default. */
export type ListOrder = 'newest' | 'oldest';

/** The last entry of the page before: the next page starts after it, in the list's order. */
export interface TimelineCursor {
	at: Date;
	id: Id;
}

export interface TimelineQuery {
	dogId?: Id;
	/** At or after. */
	from?: Date;
	/** Before. */
	to?: Date;
	/** Newest first when left out. */
	order?: ListOrder;
	after?: TimelineCursor;
	limit: number;
}
