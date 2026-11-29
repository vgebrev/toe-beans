// Exercises: /api/v1/exercises (architecture §3.8, §5.2, D49, FR-03). The curated library is
// read-only content; a household's own exercises (requirements 1.3) are its data, which any member
// adds, edits, archives or deletes.
import { z } from 'zod';

/** FR-03's skill areas, in library order. The backend's domain holds the same list. */
export const SkillArea = z.enum([
	'name-recognition',
	'recall',
	'toileting',
	'greetings',
	'settling',
	'doorbell',
	'barking',
	'loose-leash',
	'cats'
]);
export type SkillArea = z.infer<typeof SkillArea>;

export const ExerciseSource = z.object({
	title: z.string(),
	url: z.string(),
	kind: z.enum(['article', 'video'])
});
export type ExerciseSource = z.infer<typeof ExerciseSource>;

/** What a library card shows (ui.md §4.6). */
export const ExerciseSummary = z.object({
	id: z.string(),
	title: z.string(),
	skillArea: SkillArea,
	goal: z.string(),
	suggestedDurationMin: z.number().int(),
	/** Not yet reviewed. Only ever true on a local or test server; prod refuses to start with drafts. */
	draft: z.boolean()
});
export type ExerciseSummary = z.infer<typeof ExerciseSummary>;

/** An exercise as a session or a log names it. */
export const ExerciseRef = z.object({
	id: z.string(),
	/** The exercise's ID when the library no longer has it. */
	title: z.string(),
	minutes: z.number().optional(),
	/** One of the household's own (D49): no instructions beyond its notes. */
	own: z.literal(true).optional()
});
export type ExerciseRef = z.infer<typeof ExerciseRef>;

/** One of the household's own exercises, as a card or the picker shows it (ui.md §4.6). */
export const OwnExerciseSummary = z.object({
	id: z.string(),
	/** Added by the household, not reviewed library content (NFR-14). */
	own: z.literal(true),
	title: z.string(),
	skillArea: SkillArea.optional(),
	/** How the household does it: plain text, line breaks kept. */
	notes: z.string().optional(),
	/** Archived: gone from the picker, still named where it was used. */
	archived: z.boolean(),
	/** For If-Match. */
	etag: z.string()
});
export type OwnExerciseSummary = z.infer<typeof OwnExerciseSummary>;

/** The library in its order, then the household's own in the order they were added. */
export const Exercises = z.object({
	exercises: z.array(ExerciseSummary),
	own: z.array(OwnExerciseSummary)
});
export type Exercises = z.infer<typeof Exercises>;

/** Text fields are plain text: paragraphs separated by a blank line, no other line breaks. */
export const Exercise = ExerciseSummary.extend({
	contentVersion: z.number().int(),
	setup: z.string(),
	steps: z.array(z.string()),
	successCriteria: z.string(),
	ifStruggling: z.string(),
	safetyNotes: z.string().optional(),
	sources: z.array(ExerciseSource)
});
export type Exercise = z.infer<typeof Exercise>;

/** An own exercise's page: who added and last changed it, and what refers to it (ui.md §4.6). */
export const OwnExercise = OwnExerciseSummary.extend({
	createdBy: z.string(),
	createdAt: z.iso.datetime(),
	updatedBy: z.string(),
	updatedAt: z.iso.datetime(),
	usage: z.object({
		/** Logs in History. */
		logs: z.number().int(),
		/** Sessions still planned, which archiving cancels. */
		planned: z.number().int(),
		/** Anything names it, so it can be archived but not deleted. */
		used: z.boolean()
	})
});
export type OwnExercise = z.infer<typeof OwnExercise>;

/** `GET /exercises/:id`: an own exercise (with `own: true`) or the library's. */
export const ExerciseDetail = z.union([OwnExercise, Exercise]);
export type ExerciseDetail = z.infer<typeof ExerciseDetail>;

/** Shape only; the backend tidies and checks it. */
export const CreateOwnExercise = z.strictObject({
	title: z.string().max(500),
	skillArea: z.string().max(100).nullish(),
	notes: z.string().max(10_000).nullish()
});
export type CreateOwnExercise = z.infer<typeof CreateOwnExercise>;

/** A field left out stays as it was; null clears an optional one. `archived` archives or brings back. */
export const UpdateOwnExercise = CreateOwnExercise.partial().extend({
	archived: z.boolean().optional()
});
export type UpdateOwnExercise = z.infer<typeof UpdateOwnExercise>;
