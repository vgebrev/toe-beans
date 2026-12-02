// Mongo adapters for training plans and planned sessions (architecture §3.5, §4.4, §5.2), on
// HouseholdCollection so every call is scoped to the household. Indexes are created by migration
// 0006, including the unique (planId, occurrenceKey) that makes materialising idempotent. Schema 2
// (migration 0012): a plan's `time` became `times`, and a key gained its time of day.
import type { Db } from 'mongodb';
import type {
	Clock,
	PlannedSessionRepository,
	TrainingPlanRepository
} from '../../application/ports/index.js';
import type { OccurrenceKey, PlannedSession, TrainingPlan } from '../../domain/planner.js';
import { ok } from '../../domain/result.js';
import { HouseholdCollection, type Stored } from './household-collection.js';

export const TRAINING_PLANS = 'trainingPlans';
export const PLANNED_SESSIONS = 'plannedSessions';

const PLAN_SCHEMA = 2;
const SESSION_SCHEMA = 2;

export type PlanDoc = Stored<TrainingPlan>;
export type SessionDoc = Stored<PlannedSession>;

export function toPlan({ _id, schemaVersion: _, ...rest }: PlanDoc): TrainingPlan {
	return { id: _id, ...rest };
}

export function toSession({ _id, schemaVersion: _, ...rest }: SessionDoc): PlannedSession {
	return { id: _id, ...rest };
}

export function mongoTrainingPlans(db: Db, clock: Clock): TrainingPlanRepository {
	const plans = new HouseholdCollection<PlanDoc>(db.collection<PlanDoc>(TRAINING_PLANS), {
		resource: 'plan',
		schemaVersion: PLAN_SCHEMA,
		clock
	});
	return {
		async insert({ id, householdId, ...fields }) {
			return toPlan(await plans.insert(householdId, id, fields));
		},
		async findById(householdId, id) {
			const doc = await plans.findById(householdId, id);
			return doc && toPlan(doc);
		},
		async findByIds(householdId, ids) {
			return (await plans.find(householdId, { _id: { $in: [...ids] } })).map(toPlan);
		},
		countForExercise: (householdId, exerciseId) => plans.count(householdId, { exerciseId }),
		async listRunning(householdId, date) {
			const docs = await plans.find(
				householdId,
				{ $or: [{ until: { $exists: false } }, { until: { $gte: date } }] },
				{ sort: { _id: 1 } }
			);
			return docs.map(toPlan);
		},
		async update(householdId, id, expectedVersion, changes) {
			const updated = await plans.update(householdId, id, expectedVersion, changes);
			return updated.ok ? ok(toPlan(updated.value)) : updated;
		},
		advanceHorizon: (householdId, id, from, to) =>
			plans.setQuietly(householdId, id, { horizon: from }, { horizon: to }),
		// Across households, for the reminder tick (D27): the raw collection, read only.
		async householdsBehind(through) {
			const ids = await db.collection<PlanDoc>(TRAINING_PLANS).distinct('householdId', {
				horizon: { $lt: through },
				paused: { $exists: false },
				$or: [{ until: { $exists: false } }, { $expr: { $gt: ['$until', '$horizon'] } }]
			});
			return ids;
		}
	};
}

export function mongoPlannedSessions(db: Db, clock: Clock): PlannedSessionRepository {
	const sessions = new HouseholdCollection<SessionDoc>(
		db.collection<SessionDoc>(PLANNED_SESSIONS),
		{ resource: 'session', schemaVersion: SESSION_SCHEMA, clock }
	);
	return {
		async insert({ id, householdId, ...fields }) {
			return toSession(await sessions.insert(householdId, id, fields));
		},
		async insertOccurrences(householdId, list) {
			await sessions.insertMissing(
				householdId,
				list.map(({ id, householdId: _, ...fields }) => ({
					match: { planId: fields.planId, occurrenceKey: fields.occurrenceKey },
					id,
					fields
				}))
			);
		},
		async findById(householdId, id) {
			const doc = await sessions.findById(householdId, id);
			return doc && toSession(doc);
		},
		async listBetween(householdId, from, to) {
			const docs = await sessions.find(
				householdId,
				{ scheduledAt: { $gte: from, $lt: to } },
				{ sort: { scheduledAt: 1, _id: 1 } }
			);
			return docs.map(toSession);
		},
		async listFrom(householdId, planId, from) {
			const docs = await sessions.find(
				householdId,
				// A date alone sorts before that day's keys, so it means "from that day".
				{ planId, occurrenceKey: { $gte: from as OccurrenceKey } },
				{ sort: { occurrenceKey: 1 } }
			);
			return docs.map(toSession);
		},
		async update(householdId, id, expectedVersion, changes) {
			const updated = await sessions.update(householdId, id, expectedVersion, changes);
			return updated.ok ? ok(toSession(updated.value)) : updated;
		},
		cancelPlannedFor: (householdId, dogId, updatedBy) =>
			sessions.updateWhere(
				householdId,
				{ dogId, status: 'planned' },
				{ status: 'cancelled', cancelledWithDog: true, updatedBy }
			),
		async countForExercise(householdId, exerciseId) {
			// On migration 0018's (householdId, exerciseId, status) index. One after the other: in a
			// transaction the reads share its session, which takes one operation at a time.
			const total = await sessions.count(householdId, { exerciseId });
			const planned = await sessions.count(householdId, { exerciseId, status: 'planned' });
			return { total, planned };
		},
		cancelPlannedForExercise: (householdId, exerciseId, updatedBy) =>
			sessions.updateWhere(
				householdId,
				{ exerciseId, status: 'planned' },
				{ status: 'cancelled', updatedBy }
			),
		restoreFor: (householdId, dogId, from, updatedBy) =>
			sessions.updateWhere(
				householdId,
				{ dogId, status: 'cancelled', cancelledWithDog: true, scheduledAt: { $gte: from } },
				{ status: 'planned', cancelledWithDog: undefined, updatedBy }
			),
		deleteUnloggedFrom: (householdId, planId, from) =>
			sessions.deleteWhere(householdId, {
				planId,
				occurrenceKey: { $gte: from as OccurrenceKey },
				status: { $ne: 'completed' }
			}),
		// Across households, for the reminder tick (D27): the raw collection, read only. Uses the
		// (status, scheduledAt) index from migration 0008.
		async listPlannedAcrossHouseholds(from, to) {
			const docs = await db
				.collection<SessionDoc>(PLANNED_SESSIONS)
				.find({ status: 'planned', scheduledAt: { $gte: from, $lt: to } })
				.sort({ scheduledAt: 1, _id: 1 })
				.limit(5000)
				.toArray();
			return docs.map(toSession);
		}
	};
}
