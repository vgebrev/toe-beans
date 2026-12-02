// Training goals (architecture D52, FR-11): a dog working on an exercise, at a stage the caregivers
// set, in a context they name. A goal is shown with the dog's latest logs of its exercise as a
// guide; they never move the stage and no score is made of them (FR-14). Any member sets, changes,
// ends and deletes a goal, each change against the version it was based on (NFR-13). Goals never
// touch logs, plans or sessions, so changing or deleting one erases no practice (FR-11).
import { validationError } from '../../domain/errors.js';
import { isId, type Id } from '../../domain/id.js';
import { err, ok, type Result } from '../../domain/result.js';
import type { SessionLog } from '../../domain/session-log.js';
import {
	GOALS_MAX,
	changeGoal,
	cleanGoalStart,
	startEntry,
	type GoalChangeInput,
	type GoalStartInput,
	type TrainingGoal
} from '../../domain/training-goal.js';
import type { MemberContext } from '../auth/auth.js';
import {
	conflictError,
	notFound,
	staleVersion,
	type ConflictError,
	type NotFoundError,
	type StaleVersionError,
	type ValidationError
} from '../errors.js';
import {
	CHOOSE_EXERCISE,
	createExerciseCatalogue,
	type ExerciseRef
} from '../exercises/catalogue.js';
import { namesOf } from '../names.js';
import type { Ports } from '../ports/index.js';

/** How many of the dog's latest logs of the exercise a goal shows. */
export const RECENT_LOGS = 5;

/** A goal with what it's shown with: its dog, its exercise, the latest practice and names. */
export interface GoalView {
	goal: TrainingGoal;
	dog: { id: Id; name: string; archived: boolean };
	/** Undefined only for an exercise gone from the library since. */
	exercise: ExerciseRef | undefined;
	/** The library's *You're ready to move on when*; own exercises have none. */
	successCriteria: string | undefined;
	/** The dog's latest logs of the exercise, newest first. */
	recent: SessionLog[];
	/** The name of anyone the goal or its logs mention. */
	name: (id: Id) => string;
}

export interface NewGoalInput extends GoalStartInput {
	exerciseId: string;
}

type Deps = Pick<
	Ports,
	| 'goals'
	| 'dogs'
	| 'sessionLogs'
	| 'exercises'
	| 'householdExercises'
	| 'users'
	| 'clock'
	| 'ids'
	| 'logger'
>;

export type Goals = ReturnType<typeof createGoals>;

export function createGoals(ports: Deps) {
	const { goals, dogs, sessionLogs, users, clock, ids, logger } = ports;
	const catalogue = createExerciseCatalogue(ports);
	const log = logger.child({ component: 'goals' });

	const dogOf = async (ctx: MemberContext, dogId: string) =>
		isId(dogId) ? dogs.findById(ctx.householdId, dogId) : null;
	const find = async (ctx: MemberContext, id: string) =>
		isId(id) ? goals.findById(ctx.householdId, id) : null;

	/** Views of one dog's goals: one read for their exercises, one for their logs, one for names. */
	async function viewsForDog(
		ctx: MemberContext,
		dog: { id: Id; name: string; archivedAt?: Date | undefined },
		list: TrainingGoal[]
	): Promise<GoalView[]> {
		const exerciseIds = list.map((g) => g.exerciseId);
		const [refOf, recent] = await Promise.all([
			catalogue.refs(ctx.householdId, exerciseIds),
			sessionLogs.recentForDog(ctx.householdId, dog.id, exerciseIds, RECENT_LOGS)
		]);
		const name = await namesOf(users, [
			...list.flatMap((g) => [
				g.createdBy,
				g.updatedBy,
				...g.history.map((h) => h.by),
				...(g.ended ? [g.ended.by] : [])
			]),
			...recent.map((l) => l.caregiverId)
		]);
		return list.map((goal) => ({
			goal,
			dog: { id: dog.id, name: dog.name, archived: dog.archivedAt !== undefined },
			exercise: refOf(goal.exerciseId),
			successCriteria: ports.exercises.get(goal.exerciseId)?.successCriteria,
			recent: recent.filter((l) => l.exerciseId === goal.exerciseId),
			name
		}));
	}

	async function view(ctx: MemberContext, goal: TrainingGoal): Promise<GoalView | null> {
		const dog = await dogs.findById(ctx.householdId, goal.dogId);
		return dog ? (await viewsForDog(ctx, dog, [goal]))[0]! : null;
	}

	/** Why the goal can't be changed now, if it can't: its dog or exercise is archived. */
	function frozen(v: GoalView): ValidationError | null {
		if (v.dog.archived) {
			return validationError(`Bring ${v.dog.name} back to change their goals.`);
		}
		if (v.exercise?.archived) {
			return validationError(`Bring ${v.exercise.title} back to change this goal.`);
		}
		return null;
	}

	return {
		/** The dog's goals, the latest changed first, archived dogs' too. */
		async listForDog(
			ctx: MemberContext,
			dogId: string
		): Promise<Result<GoalView[], NotFoundError>> {
			const dog = await dogOf(ctx, dogId);
			if (!dog) return err(notFound('dog'));
			return ok(await viewsForDog(ctx, dog, await goals.listForDog(ctx.householdId, dog.id)));
		},

		/** Every dog's goal for the exercise, for the exercise's page. */
		async listForExercise(ctx: MemberContext, exerciseId: string): Promise<GoalView[]> {
			const list = await goals.listForExercise(ctx.householdId, exerciseId);
			const views = await Promise.all(list.map((goal) => view(ctx, goal)));
			return views.filter((v): v is GoalView => v !== null);
		},

		async get(ctx: MemberContext, id: string): Promise<Result<GoalView, NotFoundError>> {
			const goal = await find(ctx, id);
			const found = goal && (await view(ctx, goal));
			return found ? ok(found) : err(notFound('goal'));
		},

		async create(
			ctx: MemberContext,
			dogId: string,
			input: NewGoalInput
		): Promise<Result<GoalView, ValidationError | NotFoundError | ConflictError>> {
			const dog = await dogOf(ctx, dogId);
			if (!dog) return err(notFound('dog'));
			if (dog.archivedAt) {
				return err(validationError(`Bring ${dog.name} back to set a goal.`));
			}
			const exercise = await catalogue.usable(ctx.householdId, input.exerciseId);
			const start = cleanGoalStart(input);
			if (!exercise || !start.ok) {
				return err(
					validationError('The goal is not valid.', {
						...(!start.ok && start.error.fields),
						...(!exercise && { exerciseId: [CHOOSE_EXERCISE] })
					})
				);
			}
			const taken = `${dog.name} already has a goal for ${exercise.title}.`;
			if (await goals.findForDogAndExercise(ctx.householdId, dog.id, exercise.id)) {
				return err(conflictError(taken));
			}
			if ((await goals.countForDog(ctx.householdId, dog.id)) >= GOALS_MAX) {
				return err(validationError(`A dog can have up to ${GOALS_MAX} goals.`));
			}
			const now = clock.now();
			const goal = await goals.insert({
				id: ids.next(),
				householdId: ctx.householdId,
				dogId: dog.id,
				exerciseId: exercise.id,
				...start.value,
				history: [startEntry(start.value, ctx.userId, now)],
				createdBy: ctx.userId,
				updatedBy: ctx.userId
			});
			// Someone else set the same goal a moment ago: the unique index refused this one.
			if (!goal) return err(conflictError(taken));
			log.info('goal set', { householdId: ctx.householdId, goalId: goal.id });
			return ok((await viewsForDog(ctx, dog, [goal]))[0]!);
		},

		async update(
			ctx: MemberContext,
			input: { id: string; expectedVersion: number; changes: GoalChangeInput }
		): Promise<Result<GoalView, ValidationError | NotFoundError | StaleVersionError>> {
			const goal = await find(ctx, input.id);
			const current = goal && (await view(ctx, goal));
			if (!goal || !current) return err(notFound('goal'));
			const problem = frozen(current);
			if (problem) return err(problem);
			const changes = changeGoal(goal, input.changes, ctx.userId, clock.now());
			if (!changes.ok) return changes;
			// Nothing to change: no write, but a stale version still says so.
			if (!changes.value) {
				return goal.version === input.expectedVersion ? ok(current) : err(staleVersion);
			}
			const updated = await goals.update(
				ctx.householdId,
				goal.id,
				input.expectedVersion,
				changes.value
			);
			if (!updated.ok) return updated;
			const event = changes.value.history.at(-1)!.event;
			log.info(`goal ${event === 'set_aside' ? 'set aside' : event}`, {
				householdId: ctx.householdId,
				goalId: goal.id
			});
			return ok((await view(ctx, updated.value))!);
		},

		/** Deletes the goal and its history; logs, plans and sessions are untouched. */
		async remove(
			ctx: MemberContext,
			input: { id: string; expectedVersion: number }
		): Promise<Result<void, ValidationError | NotFoundError | StaleVersionError>> {
			const goal = await find(ctx, input.id);
			const current = goal && (await view(ctx, goal));
			if (!goal || !current) return err(notFound('goal'));
			const problem = frozen(current);
			if (problem) return err(problem);
			const removed = await goals.delete(ctx.householdId, goal.id, input.expectedVersion);
			if (removed.ok) log.info('goal deleted', { householdId: ctx.householdId, goalId: goal.id });
			return removed;
		}
	};
}
