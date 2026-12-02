// The Mongo filter for one page of History's timeline from one collection (architecture §5.1):
// by `field` and then by ID, newest first unless asked for oldest, starting after the cursor. The
// (householdId[, dogId], field, _id) indexes from migration 0017 serve both orders, read forwards
// or backwards.
import type { ListOrder, TimelineQuery } from '../../application/ports/index.js';

const direction = (order: ListOrder | undefined) => (order === 'oldest' ? 1 : -1);

export const timelineSort = (field: string, order?: ListOrder) =>
	({ [field]: direction(order), _id: direction(order) }) as const;

export function timelineFilter(
	field: string,
	{ dogId, from, to, order, after }: TimelineQuery
): Record<string, unknown> {
	const range: Record<string, Date> = {};
	if (from) range.$gte = from;
	if (to) range.$lt = to;
	const past = order === 'oldest' ? '$gt' : '$lt';
	return {
		...(dogId && { dogId }),
		...(Object.keys(range).length > 0 && { [field]: range }),
		...(after && {
			$or: [{ [field]: { [past]: after.at } }, { [field]: after.at, _id: { [past]: after.id } }]
		})
	};
}
