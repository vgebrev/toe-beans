// Mongo adapter for care tasks (architecture §3.5, §4.4, §5.2, D30), on HouseholdCollection so
// every call is scoped to the household, but for the reminder tick's read across households.
// Indexes come from migration 0011.
import type { Db } from 'mongodb';
import type { CareTaskRepository, Clock } from '../../application/ports/index.js';
import type { CareTask } from '../../domain/care-task.js';
import { ok } from '../../domain/result.js';
import { HouseholdCollection, type Stored } from './household-collection.js';

export const CARE_TASKS = 'careTasks';

const CARE_SCHEMA = 1;

export type CareDoc = Stored<CareTask>;

export function toTask({ _id, schemaVersion: _, ...rest }: CareDoc): CareTask {
	return { id: _id, ...rest };
}

// A task with no time sorts before timed ones on its day: Mongo puts a missing field first.
const soonest = { dueDate: 1, dueTime: 1, _id: 1 } as const;
const CLOSED = { $in: ['completed', 'cancelled'] as CareTask['status'][] };

export function mongoCareTasks(db: Db, clock: Clock): CareTaskRepository {
	const raw = db.collection<CareDoc>(CARE_TASKS);
	const tasks = new HouseholdCollection<CareDoc>(raw, {
		resource: 'care task',
		schemaVersion: CARE_SCHEMA,
		clock
	});
	return {
		async insert({ id, householdId, ...fields }) {
			return toTask(await tasks.insert(householdId, id, fields));
		},
		async findById(householdId, id) {
			const doc = await tasks.findById(householdId, id);
			return doc ? toTask(doc) : null;
		},
		async update(householdId, id, expectedVersion, changes) {
			const updated = await tasks.update(householdId, id, expectedVersion, changes);
			return updated.ok ? ok(toTask(updated.value)) : updated;
		},
		async listUpcoming(householdId, { until } = {}) {
			const docs = await tasks.find(
				householdId,
				{ status: 'upcoming', ...(until && { dueDate: { $lte: until } }) },
				{ sort: soonest, limit: 500 }
			);
			return docs.map(toTask);
		},
		// The Care tab's *Done and cancelled*, a page at a time, on the (householdId, status,
		// dueDate, _id) index from migration 0017, read forwards or backwards.
		async listClosed(householdId, { dogIds, order, after, limit }) {
			const way = order === 'oldest' ? 1 : -1;
			const past = order === 'oldest' ? '$gt' : '$lt';
			const docs = await tasks.find(
				householdId,
				{
					status: CLOSED,
					dogId: { $in: [...dogIds] },
					...(after && {
						$or: [
							{ dueDate: { [past]: after.dueDate } },
							{ dueDate: after.dueDate, _id: { [past]: after.id } }
						]
					})
				},
				{ sort: { dueDate: way, _id: way }, limit }
			);
			return docs.map(toTask);
		},
		async countClosed(householdId, dogIds) {
			return tasks.count(householdId, { status: CLOSED, dogId: { $in: [...dogIds] } });
		},
		async listClosedSince(householdId, since, limit) {
			const docs = await tasks.find(
				householdId,
				{ status: CLOSED, updatedAt: { $gte: since } },
				{ sort: soonest, limit }
			);
			return docs.map(toTask);
		},
		// History's care source (D35), on the (householdId, status, completedOn, _id) index from
		// migration 0014, read forwards or backwards.
		async listCompletedTimeline(householdId, { dogId, categories, from, to, order, after, limit }) {
			const range: Record<string, string> = {};
			if (from) range.$gte = from;
			if (to) range.$lte = to;
			const oldest = order === 'oldest';
			const way = oldest ? 1 : -1;
			const past = oldest ? '$gt' : '$lt';
			// With no ID, the page ended on a timed entry, which comes before its day's care tasks.
			const resume = after && {
				$or: [
					{ completedOn: { [after.id || !oldest ? past : '$gte']: after.date } },
					...(after.id ? [{ completedOn: after.date, _id: { [past]: after.id } }] : [])
				]
			};
			const docs = await tasks.find(
				householdId,
				{
					status: 'completed',
					...(dogId && { dogId }),
					...(categories && { category: { $in: [...categories] } }),
					...(Object.keys(range).length > 0 && { completedOn: range }),
					...resume
				},
				{ sort: { completedOn: way, _id: way }, limit }
			);
			return docs.map(toTask);
		},
		// Across households, for the reminder tick (D27): the raw collection, read only. Uses the
		// (status, dueDate) index.
		async listUpcomingAcrossHouseholds(from, to) {
			const docs = await raw
				.find({ status: 'upcoming', dueDate: { $gte: from, $lte: to } })
				.sort({ dueDate: 1, _id: 1 })
				.limit(5000)
				.toArray();
			return docs.map(toTask);
		}
	};
}
