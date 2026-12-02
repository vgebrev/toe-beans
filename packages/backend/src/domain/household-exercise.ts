// A household's own exercises (architecture D49, requirements 1.3): training the curated library
// doesn't have, named by the household and kept to it. Unlike the library's they're household data,
// written by any member, never reviewed, and shown as the household's own (NFR-14).
import { validationError, type ValidationError } from './errors.js';
import { SKILL_AREAS, type SkillArea } from './exercise.js';
import type { Id } from './id.js';
import { cleanName, cleanText } from './name.js';
import { err, ok, type Result } from './result.js';

export interface HouseholdExerciseDetails {
	/** What the household calls it, e.g. "Stop at the kerb". */
	title: string;
	/** One of the library's nine, when the household gives one. */
	skillArea?: SkillArea;
	/** How the household does it, in its own words. */
	notes?: string;
}

export interface HouseholdExercise extends HouseholdExerciseDetails {
	id: Id;
	householdId: Id;
	createdBy: Id;
	/** Who saved it last, for "Last edited by Alex" (ui.md §4.6). */
	updatedBy: Id;
	/** Archived once used rather than deleted: gone from the picker, still named where it's used. */
	archivedAt?: Date;
	/** Starts at 1 and goes up by one on every write; the ETag, and a log's exercise version. */
	version: number;
	createdAt: Date;
	updatedAt: Date;
}

export const EXERCISE_TITLE_MAX = 80;
export const EXERCISE_NOTES_MAX = 2000;
/** Far more than a household needs; it keeps one household from filling the database. */
export const HOUSEHOLD_EXERCISES_MAX = 200;

export interface HouseholdExerciseInput {
	title: string;
	skillArea?: string | undefined;
	notes?: string | undefined;
}

/** How titles are compared, so "Recall" and "recall " are the same exercise (the cue rule, D23). */
export const titleKey = (title: string): string =>
	title.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('en');

const isSkillArea = (value: string): value is SkillArea =>
	(SKILL_AREAS as readonly string[]).includes(value);

export function cleanHouseholdExercise(
	input: HouseholdExerciseInput
): Result<HouseholdExerciseDetails, ValidationError> {
	const fields: Record<string, string[]> = {};
	const title = cleanName(input.title, EXERCISE_TITLE_MAX);
	if (!title) fields.title = [`Enter a name, up to ${EXERCISE_TITLE_MAX} characters.`];

	let skillArea: SkillArea | undefined;
	if (input.skillArea !== undefined) {
		if (isSkillArea(input.skillArea)) skillArea = input.skillArea;
		else fields.skillArea = ['Choose one of the skill areas.'];
	}

	const notes = input.notes === undefined ? undefined : cleanText(input.notes, EXERCISE_NOTES_MAX);
	if (notes === null) fields.notes = [`Keep this to ${EXERCISE_NOTES_MAX} characters of text.`];

	if (!title || Object.keys(fields).length > 0) {
		return err(validationError('The exercise is not valid.', fields));
	}
	return ok({ title, ...(skillArea && { skillArea }), ...(notes && { notes }) });
}

/**
 * A field error when the household already has an exercise of this name, or the library does: a
 * picker never offers two of the same name (D49).
 */
export function duplicateTitle(
	title: string,
	own: readonly Pick<HouseholdExercise, 'id' | 'title'>[],
	library: readonly { title: string }[],
	self?: Id
): Record<string, string[]> | null {
	const key = titleKey(title);
	const ownClash = own.find((e) => e.id !== self && titleKey(e.title) === key);
	if (ownClash) {
		return { title: [`Your household already has an exercise called “${ownClash.title}”.`] };
	}
	const libraryClash = library.find((e) => titleKey(e.title) === key);
	if (libraryClash) {
		return { title: [`The library already has an exercise called “${libraryClash.title}”.`] };
	}
	return null;
}
