// The exercises a household can pick (architecture D49): the curated library and its own. Pages
// load both from `/exercises`; these helpers treat them as one list where that's all they need.
import type { ExerciseSummary, OwnExerciseSummary } from '@toe-beans/contracts';

/** An exercise from either source, as the picker hands it back. */
export type Pickable = ExerciseSummary | OwnExerciseSummary;

export const isOwn = (e: Pickable): e is OwnExerciseSummary => 'own' in e && e.own === true;

/** The library's suggested minutes; own exercises have none. */
export const minutesOf = (e: Pickable): number | undefined =>
	isOwn(e) ? undefined : e.suggestedDurationMin;

/** The exercise with this ID, from either source, archived or not. */
export function findExercise(
	library: readonly ExerciseSummary[],
	own: readonly OwnExerciseSummary[],
	id: string | null
): Pickable | undefined {
	if (id === null) return undefined;
	return own.find((e) => e.id === id) ?? library.find((e) => e.id === id);
}

/** For search and for a name the household or library already has (D23's rule, D49). */
export const fold = (s: string): string =>
	s.normalize('NFD').replace(/\p{M}/gu, '').trim().replace(/\s+/g, ' ').toLowerCase();

/** The exercise already called `title`, ignoring case and spacing, if any. */
export function sameName(
	title: string,
	library: readonly Pickable[],
	own: readonly Pickable[],
	self?: string
): Pickable | undefined {
	const key = fold(title);
	return [...own, ...library].find((e) => e.id !== self && fold(e.title) === key);
}
