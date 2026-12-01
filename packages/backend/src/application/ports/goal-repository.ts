// Storage for training goals (architecture §4.4, D52). Every method takes the household, so no call
// can reach another household's goal by ID.
import type { Id } from '../../domain/id.js';
import type { Result } from '../../domain/result.js';
import type { GoalChanges, TrainingGoal } from '../../domain/training-goal.js';
import type { NotFoundError, StaleVersionError } from '../errors.js';

export type NewGoal = Omit<TrainingGoal, 'version' | 'createdAt' | 'updatedAt'>;

type WriteResult<T> = Promise<Result<T, NotFoundError | StaleVersionError>>;

export interface GoalRepository {
	/** Null when the dog already has a goal for the exercise (a unique index). */
	insert(goal: NewGoal): Promise<TrainingGoal | null>;
	findById(householdId: Id, id: Id): Promise<TrainingGoal | null>;
	/** The dog's goals, the latest changed first. */
	listForDog(householdId: Id, dogId: Id): Promise<TrainingGoal[]>;
	/** Every dog's goal for the exercise, the latest changed first. */
	listForExercise(householdId: Id, exerciseId: string): Promise<TrainingGoal[]>;
	findForDogAndExercise(
		householdId: Id,
		dogId: Id,
		exerciseId: string
	): Promise<TrainingGoal | null>;
	countForDog(householdId: Id, dogId: Id): Promise<number>;
	/** Whether any goal names the exercise, which makes an own exercise *used* (D49). */
	countForExercise(householdId: Id, exerciseId: string): Promise<number>;
	/** Applies `changes` if the goal is still at `expectedVersion` (NFR-13). */
	update(
		householdId: Id,
		id: Id,
		expectedVersion: number,
		changes: GoalChanges
	): WriteResult<TrainingGoal>;
	delete(householdId: Id, id: Id, expectedVersion: number): WriteResult<void>;
}
