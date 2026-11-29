// Mongo adapter for a household's own exercises (architecture §3.5, §4.4, D49), on
// HouseholdCollection so every call is scoped to the household. Indexes are created by migration
// 0018.
import type { Db } from 'mongodb';
import type { Clock, HouseholdExerciseRepository } from '../../application/ports/index.js';
import type { HouseholdExercise } from '../../domain/household-exercise.js';
import { ok } from '../../domain/result.js';
import { HouseholdCollection, type Stored } from './household-collection.js';

export const HOUSEHOLD_EXERCISES = 'householdExercises';

const HOUSEHOLD_EXERCISE_SCHEMA = 1;

export type HouseholdExerciseDoc = Stored<HouseholdExercise>;

export function toHouseholdExercise({
	_id,
	schemaVersion: _,
	...rest
}: HouseholdExerciseDoc): HouseholdExercise {
	return { id: _id, ...rest };
}

export function mongoHouseholdExercises(db: Db, clock: Clock): HouseholdExerciseRepository {
	const exercises = new HouseholdCollection<HouseholdExerciseDoc>(
		db.collection<HouseholdExerciseDoc>(HOUSEHOLD_EXERCISES),
		{ resource: 'exercise', schemaVersion: HOUSEHOLD_EXERCISE_SCHEMA, clock }
	);
	return {
		async insert({ id, householdId, ...fields }) {
			return toHouseholdExercise(await exercises.insert(householdId, id, fields));
		},
		async findById(householdId, id) {
			const doc = await exercises.findById(householdId, id);
			return doc && toHouseholdExercise(doc);
		},
		async findByIds(householdId, ids) {
			if (ids.length === 0) return [];
			const docs = await exercises.find(householdId, { _id: { $in: [...ids] } });
			return docs.map(toHouseholdExercise);
		},
		async list(householdId) {
			// UUIDv7 IDs sort by creation time.
			const docs = await exercises.find(householdId, {}, { sort: { _id: 1 } });
			return docs.map(toHouseholdExercise);
		},
		async update(householdId, id, expectedVersion, changes) {
			const updated = await exercises.update(householdId, id, expectedVersion, changes);
			return updated.ok ? ok(toHouseholdExercise(updated.value)) : updated;
		},
		delete: (householdId, id, expectedVersion) => exercises.delete(householdId, id, expectedVersion)
	};
}
