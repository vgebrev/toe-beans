// One catalogue of exercises for a household (architecture D49): the curated library, the same for
// everyone, and the household's own. Everything that names an exercise (plans, sessions, logs,
// reminders, History, the export) holds just its ID and asks here, never where it came from. The
// IDs can't collide: the library's are lowercase slugs, own ones UUIDv7 (`isId`), so a library ID
// never costs a database read.
import type { Exercise, SkillArea } from '../../domain/exercise.js';
import type { HouseholdExercise } from '../../domain/household-exercise.js';
import { isId, type Id } from '../../domain/id.js';
import type { Ports } from '../ports/index.js';

/** An exercise as plans, logs and reminders name it, wherever it came from. */
export interface ExerciseRef {
	id: string;
	title: string;
	/** The library's `contentVersion`, or an own exercise's version: what a log records. */
	version: number;
	/** The library's suggested minutes; own exercises have none. */
	minutes?: number;
	skillArea?: SkillArea;
	/** The household's own, not reviewed library content (NFR-14). */
	own: boolean;
	/** An own exercise that's been archived: still named, no longer offered. */
	archived: boolean;
}

export type CatalogueEntry =
	{ source: 'library'; exercise: Exercise } | { source: 'household'; exercise: HouseholdExercise };

export const libraryRef = (e: Exercise): ExerciseRef => ({
	id: e.id,
	title: e.title,
	version: e.contentVersion,
	minutes: e.suggestedDurationMin,
	skillArea: e.skillArea,
	own: false,
	archived: false
});

export const ownRef = (e: HouseholdExercise): ExerciseRef => ({
	id: e.id,
	title: e.title,
	version: e.version,
	...(e.skillArea && { skillArea: e.skillArea }),
	own: true,
	archived: e.archivedAt !== undefined
});

export const refOf = (entry: CatalogueEntry): ExerciseRef =>
	entry.source === 'library' ? libraryRef(entry.exercise) : ownRef(entry.exercise);

export type ExerciseCatalogue = ReturnType<typeof createExerciseCatalogue>;

export function createExerciseCatalogue({
	exercises: library,
	householdExercises: own
}: Pick<Ports, 'exercises' | 'householdExercises'>) {
	async function find(householdId: Id, id: string): Promise<CatalogueEntry | undefined> {
		const fromLibrary = library.get(id);
		if (fromLibrary) return { source: 'library', exercise: fromLibrary };
		if (!isId(id)) return undefined;
		const found = await own.findById(householdId, id);
		return found ? { source: 'household', exercise: found } : undefined;
	}

	/** The exercise, archived or not, as records name it. */
	async function ref(householdId: Id, id: string): Promise<ExerciseRef | undefined> {
		const entry = await find(householdId, id);
		return entry && refOf(entry);
	}

	return {
		find,
		ref,

		/** One read for every exercise a list of records names. */
		async refs(
			householdId: Id,
			ids: Iterable<string>
		): Promise<(id: string) => ExerciseRef | undefined> {
			const ownIds = [...new Set(ids)].filter((id): id is Id => !library.get(id) && isId(id));
			const found = ownIds.length > 0 ? await own.findByIds(householdId, ownIds) : [];
			const byId = new Map(found.map((e) => [e.id as string, ownRef(e)]));
			return (id) => {
				const fromLibrary = library.get(id);
				return fromLibrary ? libraryRef(fromLibrary) : byId.get(id);
			};
		},

		/** An exercise that can be planned or logged now: the library's, or an own one not archived. */
		async usable(householdId: Id, id: string): Promise<ExerciseRef | undefined> {
			const found = await ref(householdId, id);
			return found && !found.archived ? found : undefined;
		}
	};
}

/** For a field error: an exercise that isn't in the catalogue, or is archived. */
export const CHOOSE_EXERCISE = 'Choose an exercise.';
