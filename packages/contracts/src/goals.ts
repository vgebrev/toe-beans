// Training goals (architecture D52, FR-11): a dog's goals at /api/v1/dogs/:id/goals, every dog's
// goal for an exercise at /api/v1/goals?exercise=…, and one goal at /api/v1/goals/:id.
import { z } from 'zod';
import { Outcome } from './session-logs.js';

export const GoalStage = z.enum(['introduced', 'developing', 'reliable']);
export type GoalStage = z.infer<typeof GoalStage>;

export const GoalEnding = z.enum(['achieved', 'set_aside']);
export type GoalEnding = z.infer<typeof GoalEnding>;

export const GoalEvent = z.enum(['started', 'changed', 'achieved', 'set_aside', 'reopened']);
export type GoalEvent = z.infer<typeof GoalEvent>;

export const Goal = z.object({
	id: z.string(),
	dog: z.object({ id: z.string(), name: z.string(), archived: z.boolean() }),
	exercise: z.object({
		id: z.string(),
		/** Null for an exercise gone from the library since. */
		title: z.string().nullable(),
		own: z.boolean(),
		archived: z.boolean(),
		/** The library's *You're ready to move on when*; own exercises have none. */
		successCriteria: z.string().optional()
	}),
	stage: GoalStage,
	context: z.string().optional(),
	ended: z.object({ as: GoalEnding, at: z.iso.datetime(), by: z.string() }).optional(),
	/** Newest first; `by` is a name. */
	history: z.array(
		z.object({
			at: z.iso.datetime(),
			by: z.string(),
			event: GoalEvent,
			stage: GoalStage,
			context: z.string().optional()
		})
	),
	/** The dog's latest logs of the exercise, newest first: a guide, never a score (FR-14). */
	recent: z.array(
		z.object({
			id: z.string(),
			practisedAt: z.iso.datetime(),
			outcome: Outcome,
			by: z.string(),
			/** The log's note, FR-14's recent progress notes beside the skill (D53). */
			notes: z.string().optional()
		})
	),
	updatedAt: z.iso.datetime(),
	etag: z.string()
});
export type Goal = z.infer<typeof Goal>;

/** The latest changed first. */
export const Goals = z.object({ goals: z.array(Goal) });
export type Goals = z.infer<typeof Goals>;

/** Shape only; the backend tidies and checks the meaning. Stage is Introduced unless given. */
export const CreateGoal = z.strictObject({
	exerciseId: z.string().max(100),
	stage: z.string().max(50).optional(),
	context: z.string().max(1_000).nullish()
});
export type CreateGoal = z.infer<typeof CreateGoal>;

/**
 * A field left out stays as it was; null clears the context. `ended` on its own ends the goal
 * (`achieved`, `set_aside`) or, as null, reopens it.
 */
export const UpdateGoal = z.strictObject({
	stage: z.string().max(50).optional(),
	context: z.string().max(1_000).nullish(),
	ended: z.string().max(50).nullable().optional()
});
export type UpdateGoal = z.infer<typeof UpdateGoal>;
