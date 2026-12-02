// An in-memory double for the goal repository, for unit tests of the use cases. The Mongo adapter
// has its own integration test.
import type { GoalRepository } from '../application/ports/index.js';
import { notFound, staleVersion } from '../application/errors.js';
import { err, ok } from '../domain/result.js';
import type { TrainingGoal } from '../domain/training-goal.js';
import { versionedStore } from './versioned-store.js';

export function memoryGoals(now: () => Date): GoalRepository & { all(): TrainingGoal[] } {
	const store = versionedStore<TrainingGoal>(now, 'goal');
	const { items, inHousehold } = store;
	const where = (householdId: string, match: (g: TrainingGoal) => boolean) =>
		[...items.values()]
			.filter((g) => g.householdId === householdId && match(g))
			.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime() || b.id.localeCompare(a.id));
	return {
		all: () => structuredClone([...items.values()]),
		async insert(goal) {
			const taken = [...items.values()].some(
				(g) =>
					g.householdId === goal.householdId &&
					g.dogId === goal.dogId &&
					g.exerciseId === goal.exerciseId
			);
			return taken ? null : store.insert(goal);
		},
		findById: async (householdId, id) => structuredClone(inHousehold(householdId, id) ?? null),
		listForDog: async (householdId, dogId) =>
			structuredClone(where(householdId, (g) => g.dogId === dogId)),
		listForExercise: async (householdId, exerciseId) =>
			structuredClone(where(householdId, (g) => g.exerciseId === exerciseId)),
		findForDogAndExercise: async (householdId, dogId, exerciseId) =>
			structuredClone(
				where(householdId, (g) => g.dogId === dogId && g.exerciseId === exerciseId)[0] ?? null
			),
		countForDog: async (householdId, dogId) => where(householdId, (g) => g.dogId === dogId).length,
		countForExercise: async (householdId, exerciseId) =>
			where(householdId, (g) => g.exerciseId === exerciseId).length,
		update: async (householdId, id, expectedVersion, changes) =>
			store.update(householdId, id, expectedVersion, changes),
		async delete(householdId, id, expectedVersion) {
			const goal = inHousehold(householdId, id);
			if (!goal) return err(notFound('goal'));
			if (goal.version !== expectedVersion) return err(staleVersion);
			items.delete(id);
			return ok(undefined);
		}
	};
}
