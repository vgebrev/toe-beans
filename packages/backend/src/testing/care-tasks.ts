// An in-memory double for the care task repository, for unit tests of the use cases and the tick.
// The Mongo adapter has its own integration test.
import type { CareTaskRepository } from '../application/ports/index.js';
import type { CareTask } from '../domain/care-task.js';
import { versionedStore } from './versioned-store.js';

const due = (t: CareTask) => `${t.dueDate} ${t.dueTime ?? ''}`;
/** Code-unit order, as Mongo compares strings. */
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const soonest = (a: CareTask, b: CareTask) =>
	due(a).localeCompare(due(b)) || a.id.localeCompare(b.id);

export function memoryCareTasks(now: () => Date): CareTaskRepository & { all(): CareTask[] } {
	const store = versionedStore<CareTask>(now, 'care task');
	const { items, inHousehold: own } = store;
	const inHousehold = (householdId: string) =>
		[...items.values()].filter((t) => t.householdId === householdId);
	return {
		all: () => structuredClone([...items.values()]),
		insert: async (task) => store.insert(task),
		findById: async (householdId, id) => structuredClone(own(householdId, id) ?? null),
		update: async (householdId, id, expectedVersion, changes) =>
			store.update(householdId, id, expectedVersion, changes),
		listUpcoming: async (householdId, { until } = {}) =>
			structuredClone(
				inHousehold(householdId)
					.filter((t) => t.status === 'upcoming' && (!until || t.dueDate <= until))
					.sort(soonest)
			),
		listClosed: async (householdId, { dogIds, order, after, limit }) => {
			const way = order === 'oldest' ? 1 : -1;
			const compare = (a: { dueDate: string; id: string }, b: { dueDate: string; id: string }) =>
				way * (cmp(a.dueDate, b.dueDate) || cmp(a.id, b.id));
			return structuredClone(
				inHousehold(householdId)
					.filter(
						(t) =>
							t.status !== 'upcoming' &&
							dogIds.includes(t.dogId) &&
							(!after || compare(t, { dueDate: after.dueDate, id: after.id }) > 0)
					)
					.sort(compare)
					.slice(0, limit)
			);
		},
		countClosed: async (householdId, dogIds) =>
			inHousehold(householdId).filter((t) => t.status !== 'upcoming' && dogIds.includes(t.dogId))
				.length,
		listClosedSince: async (householdId, since, limit) =>
			structuredClone(
				inHousehold(householdId)
					.filter((t) => t.status !== 'upcoming' && t.updatedAt >= since)
					.sort(soonest)
					.slice(0, limit)
			),
		listCompletedTimeline: async (
			householdId,
			{ dogId, categories, from, to, order, after, limit }
		) => {
			const way = order === 'oldest' ? 1 : -1;
			const compare = (a: CareTask, b: CareTask) =>
				way * (cmp(a.completedOn!, b.completedOn!) || cmp(a.id, b.id));
			// Past the cursor; with no ID, a timed entry on its day, before the day's care tasks.
			const pastCursor = (t: CareTask) => {
				if (!after) return true;
				const day = way * cmp(t.completedOn!, after.date);
				if (day !== 0) return day > 0;
				return after.id === undefined ? way > 0 : way * cmp(t.id, after.id) > 0;
			};
			return structuredClone(
				inHousehold(householdId)
					.filter(
						(t) =>
							t.status === 'completed' &&
							t.completedOn !== undefined &&
							(!dogId || t.dogId === dogId) &&
							(!categories || categories.includes(t.category)) &&
							(!from || t.completedOn >= from) &&
							(!to || t.completedOn <= to) &&
							pastCursor(t)
					)
					.sort(compare)
					.slice(0, limit)
			);
		},
		listUpcomingAcrossHouseholds: async (from, to) =>
			structuredClone(
				[...items.values()]
					.filter((t) => t.status === 'upcoming' && t.dueDate >= from && t.dueDate <= to)
					.sort(soonest)
			)
	};
}
