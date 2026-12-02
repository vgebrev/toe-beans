// A dog's starter plan (architecture D54, FR-13): /api/v1/dogs/:id/starter-plan, and
// /api/v1/dogs/:id/starter-plan/dismissed/:key to set a suggestion aside (PUT) or bring it back
// (DELETE). Suggestions only: no dates, no order beyond "start this first".
import { z } from 'zod';
import { CareCategory } from './care-tasks.js';
import { SkillArea } from './exercises.js';

/** `exercise:<id>` or `checkpoint:<id>`. */
export const SuggestionKey = z.string().regex(/^(exercise|checkpoint):[a-z0-9]+(?:-[a-z0-9]+)*$/);

export const StarterPlan = z.object({
	dog: z.object({ id: z.string(), name: z.string(), archived: z.boolean() }),
	/** Absent when the dog's birth date isn't known. */
	ageWeeks: z.number().int().nonnegative().optional(),
	exercises: z.array(
		z.object({
			key: SuggestionKey,
			id: z.string(),
			title: z.string(),
			skillArea: SkillArea,
			minutes: z.number().int(),
			why: z.string(),
			/** Best started young, and the dog is still young. */
			early: z.boolean(),
			/** Not reviewed yet: only a local server suggests these. */
			draft: z.boolean()
		})
	),
	checkpoints: z.array(
		z.object({
			key: SuggestionKey,
			id: z.string(),
			title: z.string(),
			category: CareCategory,
			text: z.string(),
			draft: z.boolean()
		})
	),
	/** Set aside, and can be suggested again. */
	dismissed: z.array(z.object({ key: SuggestionKey, title: z.string() }))
});
export type StarterPlan = z.infer<typeof StarterPlan>;
