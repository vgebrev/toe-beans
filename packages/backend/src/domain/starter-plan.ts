// The age-aware starter plan (architecture D54, FR-13, NFR-14): suggestions for one dog, worked out
// when asked from its age, what it has started and what the household dismissed. Suggestions, not a
// programme: no order beyond "start this first", no dates for care, and a puppy school's or a
// trainer's plan comes first. Exercises come from the library's `plan` tags, care prompts from
// `content/checkpoints`, both reviewed content (architecture §3.8).
import { addDays, daysBetween, type PlainDate } from './calendar.js';
import type { CareCategory } from './care-task.js';
import type { BirthDate } from './dog.js';
import type { Exercise, ExerciseSource } from './exercise.js';

/** The socialisation period (AVSAB): exercises marked `early` are listed first until then. */
export const EARLY_UNTIL_WEEKS = 16;

/**
 * A care prompt: something to ask the vet about at an age, never a date (NFR-14, FR-13). Taking
 * it up opens a care task in its category with the date left for the household to choose.
 */
export interface CareCheckpoint {
	id: string;
	title: string;
	category: CareCategory;
	fromWeeks: number;
	/** Shown until the dog is this old; left out, at any age from `fromWeeks`. */
	untilWeeks?: number;
	text: string;
	sources: readonly ExerciseSource[];
	review?: { by: string; at: string };
}

/** What's dismissed is kept by key, so an exercise and a checkpoint can share an id. */
export type SuggestionKey = `exercise:${string}` | `checkpoint:${string}`;

export const exerciseKey = (id: string): SuggestionKey => `exercise:${id}`;
export const checkpointKey = (id: string): SuggestionKey => `checkpoint:${id}`;

export function isSuggestionKey(value: string): value is SuggestionKey {
	return /^(exercise|checkpoint):[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
}

/** The dog's age in whole weeks on `today`, if its birth date is known. */
export function ageInWeeks(birth: BirthDate | undefined, today: PlainDate): number | undefined {
	if (!birth) return undefined;
	return Math.max(0, Math.floor(daysBetween(birth.date, today) / 7));
}

export interface StarterPlanInput {
	today: PlainDate;
	birth?: BirthDate | undefined;
	/** The library, in library order. */
	exercises: readonly Exercise[];
	checkpoints: readonly CareCheckpoint[];
	/** Exercises the dog has started: a goal, ended or not, or a log. */
	started: ReadonlySet<string>;
	/** The dog's care tasks that are upcoming or done, never cancelled ones. */
	care: readonly { category: CareCategory; title: string; dueDate: PlainDate }[];
	dismissed: ReadonlySet<string>;
}

/** `draft` is an unreviewed tag or prompt, which only a local server offers (D54). */
export interface ExerciseSuggestion {
	exercise: Exercise;
	draft: boolean;
}

export interface CheckpointSuggestion {
	checkpoint: CareCheckpoint;
	draft: boolean;
}

export interface StarterPlan {
	/** Undefined when the dog's birth date isn't known: then nothing is held back by age. */
	ageWeeks: number | undefined;
	exercises: ExerciseSuggestion[];
	checkpoints: CheckpointSuggestion[];
	/** What the household dismissed and could bring back, in content order. */
	dismissed: (
		{ kind: 'exercise'; exercise: Exercise } | { kind: 'checkpoint'; checkpoint: CareCheckpoint }
	)[];
}

const sameTitle = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Whether the dog's care already covers the checkpoint: a task in its category (for `other`, with
 * its title) due on or after the day the dog reached `fromWeeks`, so last year's vet visit doesn't
 * stand in for this year's check. Without a birth date, any such task covers it.
 */
function covered(
	checkpoint: CareCheckpoint,
	care: StarterPlanInput['care'],
	birth: BirthDate | undefined
): boolean {
	const since = birth ? addDays(birth.date, checkpoint.fromWeeks * 7) : undefined;
	return care.some(
		(task) =>
			task.category === checkpoint.category &&
			(checkpoint.category !== 'other' || sameTitle(task.title, checkpoint.title)) &&
			(since === undefined || task.dueDate >= since)
	);
}

export function starterPlan(input: StarterPlanInput): StarterPlan {
	const { exercises, checkpoints, started, dismissed } = input;
	const ageWeeks = ageInWeeks(input.birth, input.today);
	const old = (weeks: number) => ageWeeks === undefined || ageWeeks >= weeks;

	const tagged = exercises.filter((e) => e.plan);
	const offered = tagged.filter(
		(e) =>
			!started.has(e.id) && old(e.plan!.fromWeeks) && e.plan!.after.every((id) => started.has(id))
	);
	const young = ageWeeks !== undefined && ageWeeks < EARLY_UNTIL_WEEKS;
	const ordered = young
		? [...offered.filter((e) => e.plan!.early), ...offered.filter((e) => !e.plan!.early)]
		: offered;

	const shown = checkpoints;
	const due = shown.filter((c) =>
		ageWeeks === undefined
			? c.fromWeeks === 0 && c.untilWeeks === undefined
			: ageWeeks >= c.fromWeeks && (c.untilWeeks === undefined || ageWeeks < c.untilWeeks)
	);

	return {
		ageWeeks,
		exercises: ordered
			.filter((e) => !dismissed.has(exerciseKey(e.id)))
			.map((exercise) => ({ exercise, draft: !exercise.plan!.review })),
		checkpoints: due
			.filter((c) => !dismissed.has(checkpointKey(c.id)) && !covered(c, input.care, input.birth))
			.map((checkpoint) => ({ checkpoint, draft: !checkpoint.review })),
		dismissed: [
			...tagged
				.filter((e) => dismissed.has(exerciseKey(e.id)) && !started.has(e.id))
				.map((exercise) => ({ kind: 'exercise' as const, exercise })),
			...shown
				.filter((c) => dismissed.has(checkpointKey(c.id)))
				.map((checkpoint) => ({ kind: 'checkpoint' as const, checkpoint }))
		]
	};
}

/** What stops the checkpoints shipping: a bad age range or a repeated id. Empty when they may. */
export function checkpointProblems(checkpoints: readonly CareCheckpoint[]): string[] {
	const problems: string[] = [];
	const seen = new Set<string>();
	for (const c of checkpoints) {
		if (seen.has(c.id)) problems.push(`${c.id}: the id is used twice`);
		seen.add(c.id);
		if (c.untilWeeks !== undefined && c.untilWeeks <= c.fromWeeks) {
			problems.push(`${c.id}: untilWeeks must be after fromWeeks`);
		}
	}
	return problems;
}
