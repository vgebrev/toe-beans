// A dog's starter plan (architecture D54, FR-13): suggestions worked out when asked, from its age,
// the exercises it has started (a goal, ended or not, or a log) and its care, less what the
// household dismissed. Nothing about a suggestion is stored but its dismissal: taking one up makes a
// goal or a care task through their own use cases. Only the household's own dog is planned for; any
// other is the same 404 as a missing one (§4.4).
import { todayIn } from '../../domain/calendar.js';
import { validationError } from '../../domain/errors.js';
import { isId } from '../../domain/id.js';
import { err, ok, type Result } from '../../domain/result.js';
import {
	checkpointKey,
	exerciseKey,
	isSuggestionKey,
	starterPlan,
	type StarterPlan,
	type SuggestionKey
} from '../../domain/starter-plan.js';
import type { Dog } from '../../domain/dog.js';
import type { PlannerContext } from '../auth/auth.js';
import { notFound, type NotFoundError, type ValidationError } from '../errors.js';
import type { Ports } from '../ports/index.js';

/** More care tasks than any dog has had; the plan only asks whether there's one of a kind. */
const CARE_READ = 500;

export interface StarterPlanView extends StarterPlan {
	dog: { id: Dog['id']; name: string; archived: boolean };
}

type Deps = Pick<
	Ports,
	| 'dogs'
	| 'goals'
	| 'sessionLogs'
	| 'careTasks'
	| 'exercises'
	| 'checkpoints'
	| 'suggestionDismissals'
	| 'clock'
	| 'ids'
>;

export type StarterPlans = ReturnType<typeof createStarterPlans>;

export function createStarterPlans(ports: Deps) {
	const { dogs, goals, sessionLogs, careTasks, exercises, checkpoints, suggestionDismissals } =
		ports;

	const dogOf = async (ctx: PlannerContext, dogId: string) =>
		isId(dogId) ? dogs.findById(ctx.householdId, dogId) : null;

	async function planFor(ctx: PlannerContext, dog: Dog): Promise<StarterPlanView> {
		const tagged = exercises
			.all()
			.filter((e) => e.plan)
			.map((e) => e.id);
		const [dogGoals, logs, upcoming, done, dismissed] = await Promise.all([
			goals.listForDog(ctx.householdId, dog.id),
			sessionLogs.recentForDog(ctx.householdId, dog.id, tagged, 1),
			careTasks.listUpcoming(ctx.householdId),
			careTasks.listCompletedTimeline(ctx.householdId, { dogId: dog.id, limit: CARE_READ }),
			suggestionDismissals.listForDog(ctx.householdId, dog.id)
		]);
		const plan = starterPlan({
			today: todayIn(ports.clock.now(), ctx.timeZone),
			birth: dog.birth,
			exercises: exercises.all(),
			checkpoints: checkpoints.all(),
			started: new Set([...dogGoals.map((g) => g.exerciseId), ...logs.map((l) => l.exerciseId)]),
			care: [...upcoming.filter((t) => t.dogId === dog.id), ...done],
			dismissed: new Set(dismissed)
		});
		return {
			...plan,
			dog: { id: dog.id, name: dog.name, archived: dog.archivedAt !== undefined }
		};
	}

	/** The key, if it names an exercise in the plan or a care prompt. */
	function known(key: string): key is SuggestionKey {
		if (!isSuggestionKey(key)) return false;
		return (
			exercises.all().some((e) => e.plan && exerciseKey(e.id) === key) ||
			checkpoints.all().some((c) => checkpointKey(c.id) === key)
		);
	}

	async function change(
		ctx: PlannerContext,
		dogId: string,
		key: string,
		write: (dog: Dog, key: SuggestionKey) => Promise<void>
	): Promise<Result<StarterPlanView, NotFoundError | ValidationError>> {
		const dog = await dogOf(ctx, dogId);
		if (!dog) return err(notFound('dog'));
		if (dog.archivedAt) return err(validationError(`Bring ${dog.name} back to change their plan.`));
		if (!known(key)) return err(validationError('That suggestion isn’t offered any more.'));
		await write(dog, key);
		return ok(await planFor(ctx, dog));
	}

	return {
		async get(ctx: PlannerContext, dogId: string): Promise<Result<StarterPlanView, NotFoundError>> {
			const dog = await dogOf(ctx, dogId);
			return dog ? ok(await planFor(ctx, dog)) : err(notFound('dog'));
		},

		/** Sets the suggestion aside for this dog; the same again changes nothing. */
		dismiss: (ctx: PlannerContext, dogId: string, key: string) =>
			change(ctx, dogId, key, (dog, k) =>
				suggestionDismissals.add(ctx.householdId, dog.id, k, ports.ids.next())
			),

		/** Suggests it again, if it still applies. */
		restore: (ctx: PlannerContext, dogId: string, key: string) =>
			change(ctx, dogId, key, (dog, k) => suggestionDismissals.remove(ctx.householdId, dog.id, k))
	};
}
