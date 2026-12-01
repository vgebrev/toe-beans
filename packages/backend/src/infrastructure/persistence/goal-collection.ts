// Mongo adapter for training goals (architecture §3.5, §4.4, D52), on HouseholdCollection so every
// call is scoped to the household. Indexes are created by migration 0020, including the unique one
// that keeps a dog to one goal per exercise.
import type { Db } from 'mongodb';
import type { Clock, GoalRepository } from '../../application/ports/index.js';
import { ok } from '../../domain/result.js';
import type { TrainingGoal } from '../../domain/training-goal.js';
import { HouseholdCollection, type Stored } from './household-collection.js';
import { isDuplicateKey } from './mongo.js';

export const GOALS = 'goals';

const SCHEMA = 1;

export type GoalDoc = Stored<TrainingGoal>;

export const toGoal = ({ _id, schemaVersion: _, ...rest }: GoalDoc): TrainingGoal => ({
	id: _id,
	...rest
});

/** The latest changed first; a dog has a few dozen at most, so they're sorted in the query. */
const latestFirst = { sort: { updatedAt: -1, _id: -1 } } as const;

export function mongoGoals(db: Db, clock: Clock): GoalRepository {
	const goals = new HouseholdCollection<GoalDoc>(db.collection<GoalDoc>(GOALS), {
		resource: 'goal',
		schemaVersion: SCHEMA,
		clock
	});
	return {
		async insert({ id, householdId, ...fields }) {
			try {
				return toGoal(await goals.insert(householdId, id, fields));
			} catch (e) {
				if (isDuplicateKey(e)) return null;
				throw e;
			}
		},
		async findById(householdId, id) {
			const doc = await goals.findById(householdId, id);
			return doc && toGoal(doc);
		},
		async listForDog(householdId, dogId) {
			return (await goals.find(householdId, { dogId }, latestFirst)).map(toGoal);
		},
		async listForExercise(householdId, exerciseId) {
			return (await goals.find(householdId, { exerciseId }, latestFirst)).map(toGoal);
		},
		async findForDogAndExercise(householdId, dogId, exerciseId) {
			const [doc] = await goals.find(householdId, { dogId, exerciseId });
			return doc ? toGoal(doc) : null;
		},
		countForDog: (householdId, dogId) => goals.count(householdId, { dogId }),
		countForExercise: (householdId, exerciseId) => goals.count(householdId, { exerciseId }),
		async update(householdId, id, expectedVersion, changes) {
			const updated = await goals.update(householdId, id, expectedVersion, changes);
			return updated.ok ? ok(toGoal(updated.value)) : updated;
		},
		delete: (householdId, id, expectedVersion) => goals.delete(householdId, id, expectedVersion)
	};
}
