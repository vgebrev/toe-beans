// Storage for a household's own exercises (architecture §4.4, D49). Every method takes the
// household, so no call can reach another household's exercise by ID.
import type {
	HouseholdExercise,
	HouseholdExerciseDetails
} from '../../domain/household-exercise.js';
import type { Id } from '../../domain/id.js';
import type { Result } from '../../domain/result.js';
import type { NotFoundError, StaleVersionError } from '../errors.js';

export type NewHouseholdExercise = Omit<HouseholdExercise, 'version' | 'createdAt' | 'updatedAt'>;

/** A field set to undefined is removed: `notes: undefined` forgets the notes. */
export type HouseholdExerciseChanges = {
	[K in keyof HouseholdExerciseDetails]?: HouseholdExerciseDetails[K];
} & { archivedAt?: Date | undefined; updatedBy: Id };

export interface HouseholdExerciseRepository {
	insert(exercise: NewHouseholdExercise): Promise<HouseholdExercise>;
	findById(householdId: Id, id: Id): Promise<HouseholdExercise | null>;
	findByIds(householdId: Id, ids: readonly Id[]): Promise<HouseholdExercise[]>;
	/** Every one, archived too, in the order they were added. */
	list(householdId: Id): Promise<HouseholdExercise[]>;
	/** Applies `changes` if the exercise is still at `expectedVersion` (NFR-13). */
	update(
		householdId: Id,
		id: Id,
		expectedVersion: number,
		changes: HouseholdExerciseChanges
	): Promise<Result<HouseholdExercise, NotFoundError | StaleVersionError>>;
	/** Deletes the exercise if it's still at `expectedVersion`. */
	delete(
		householdId: Id,
		id: Id,
		expectedVersion: number
	): Promise<Result<void, NotFoundError | StaleVersionError>>;
}
