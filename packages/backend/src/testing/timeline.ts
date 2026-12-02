// The timeline page an in-memory repository returns, as the Mongo adapters do (architecture §5.1).
import type { TimelineQuery } from '../application/ports/index.js';
import type { Id } from '../domain/id.js';

export function timelinePage<T extends { id: Id; dogId: Id }>(
	items: readonly T[],
	at: (item: T) => Date,
	{ dogId, from, to, order, after, limit }: TimelineQuery
): T[] {
	const time = (item: T) => at(item).getTime();
	const way = order === 'oldest' ? 1 : -1;
	/** Positive when `a` comes after `b` in the list. */
	const compare = (a: T, b: { at: number; id: string }) =>
		way * (time(a) - b.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
	return items
		.filter(
			(item) =>
				(!dogId || item.dogId === dogId) &&
				(!from || time(item) >= from.getTime()) &&
				(!to || time(item) < to.getTime()) &&
				(!after || compare(item, { at: after.at.getTime(), id: after.id }) > 0)
		)
		.sort((a, b) => compare(a, { at: time(b), id: b.id }))
		.slice(0, limit);
}
