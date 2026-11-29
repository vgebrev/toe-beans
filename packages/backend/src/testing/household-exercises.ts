// In-memory double for a household's own exercises, for unit tests of the use cases. The Mongo
// adapter has its own integration test.
import type { HouseholdExerciseRepository } from '../application/ports/index.js';
import { notFound, staleVersion } from '../application/errors.js';
import type { HouseholdExercise } from '../domain/household-exercise.js';
import { err, ok } from '../domain/result.js';
import { versionedStore } from './versioned-store.js';

export function memoryHouseholdExercises(
	now: () => Date
): HouseholdExerciseRepository & { all(): HouseholdExercise[] } {
	const store = versionedStore<HouseholdExercise>(now, 'exercise');
	const { items, inHousehold } = store;
	const own = (householdId: string) =>
		[...items.values()]
			.filter((e) => e.householdId === householdId)
			.sort((a, b) => a.id.localeCompare(b.id));
	return {
		all: () => structuredClone([...items.values()]),
		insert: async (exercise) => store.insert(exercise),
		findById: async (householdId, id) => structuredClone(inHousehold(householdId, id) ?? null),
		findByIds: async (householdId, ids) =>
			structuredClone(own(householdId).filter((e) => ids.includes(e.id))),
		list: async (householdId) => structuredClone(own(householdId)),
		update: async (householdId, id, expectedVersion, changes) =>
			store.update(householdId, id, expectedVersion, changes),
		async delete(householdId, id, expectedVersion) {
			const exercise = inHousehold(householdId, id);
			if (!exercise) return err(notFound('exercise'));
			if (exercise.version !== expectedVersion) return err(staleVersion);
			items.delete(id);
			return ok(undefined);
		}
	};
}
