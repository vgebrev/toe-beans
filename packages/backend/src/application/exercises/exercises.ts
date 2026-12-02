// The exercises a household can train (FR-03, architecture D49): the curated library, read-only and
// the same for everyone, and the household's own, which any member adds, edits, archives or
// deletes (requirements 1.3). Own exercises are household data like cues: every read and write is
// scoped to the household, and every change carries the version it was based on (NFR-13).
import { conflictError, validationError } from '../../domain/errors.js';
import type { Exercise } from '../../domain/exercise.js';
import {
	cleanHouseholdExercise,
	duplicateTitle,
	HOUSEHOLD_EXERCISES_MAX,
	type HouseholdExercise
} from '../../domain/household-exercise.js';
import { isId } from '../../domain/id.js';
import { err, ok, type Result } from '../../domain/result.js';
import type { MemberContext, PlannerContext } from '../auth/auth.js';
import {
	notFound,
	type ConflictError,
	type NotFoundError,
	type StaleVersionError,
	type ValidationError
} from '../errors.js';
import { namesOf } from '../names.js';
import type { Planner } from '../planner/planner.js';
import type { Ports } from '../ports/index.js';
import { createExerciseCatalogue } from './catalogue.js';

/** What a person sends. In an update, a missing field stays as it was and null clears it. */
export interface HouseholdExerciseInput {
	title?: string | undefined;
	skillArea?: string | null | undefined;
	notes?: string | null | undefined;
}

/** What refers to an own exercise: whether it can be deleted, or only archived (D49). */
export interface ExerciseUsage {
	/** Logs in History. */
	logs: number;
	/** Sessions still planned, which archiving cancels. */
	planned: number;
	/**
	 * Anything at all names it: a series, a session, a goal (D52), or a log, deleted ones not yet
	 * purged too.
	 */
	used: boolean;
}

/** An own exercise with the names of who added it and who changed it last. */
export interface HouseholdExerciseView {
	exercise: HouseholdExercise;
	createdByName: string;
	updatedByName: string;
}

export interface Catalogue {
	library: readonly Exercise[];
	/** In the order they were added, archived ones too. */
	own: HouseholdExerciseView[];
}

export type ExerciseDetail =
	| { source: 'library'; exercise: Exercise }
	| { source: 'household'; view: HouseholdExerciseView; usage: ExerciseUsage };

type WriteFailure = NotFoundError | StaleVersionError;

export type Exercises = ReturnType<typeof createExercises>;

export function createExercises(
	{
		exercises: library,
		householdExercises: own,
		plans,
		plannedSessions,
		sessionLogs,
		goals,
		users,
		uow,
		clock,
		ids,
		logger
	}: Pick<
		Ports,
		| 'exercises'
		| 'householdExercises'
		| 'plans'
		| 'plannedSessions'
		| 'sessionLogs'
		| 'goals'
		| 'users'
		| 'uow'
		| 'clock'
		| 'ids'
		| 'logger'
	>,
	planner: Pick<Planner, 'exerciseArchived'>
) {
	const log = logger.child({ component: 'exercises' });
	const catalogue = createExerciseCatalogue({ exercises: library, householdExercises: own });

	/** A library ID or a malformed one can't be an own exercise, so it's not found without a read. */
	const findOwn = async (ctx: MemberContext, id: string) =>
		isId(id) ? own.findById(ctx.householdId, id) : null;

	async function views(list: HouseholdExercise[]): Promise<HouseholdExerciseView[]> {
		const name = await namesOf(
			users,
			list.flatMap((e) => [e.createdBy, e.updatedBy])
		);
		return list.map((exercise) => ({
			exercise,
			createdByName: name(exercise.createdBy),
			updatedByName: name(exercise.updatedBy)
		}));
	}
	const view = async (e: HouseholdExercise) => (await views([e]))[0]!;

	/**
	 * What refers to the exercise. One read after another: inside a transaction (deleting) the
	 * reads share its session, which takes one operation at a time.
	 */
	async function usage(ctx: MemberContext, id: string): Promise<ExerciseUsage> {
		const series = await plans.countForExercise(ctx.householdId, id);
		const sessions = await plannedSessions.countForExercise(ctx.householdId, id);
		const logs = await sessionLogs.countForExercise(ctx.householdId, id);
		const goalCount = await goals.countForExercise(ctx.householdId, id);
		return {
			logs: logs.live,
			planned: sessions.planned,
			used: series + sessions.total + logs.live + logs.deleted + goalCount > 0
		};
	}

	const invalid = (fields: Record<string, string[]>) =>
		err(validationError('The exercise is not valid.', fields));

	return {
		usage,

		/** The library in its order, and the household's own. */
		async list(ctx: MemberContext): Promise<Catalogue> {
			return { library: library.all(), own: await views(await own.list(ctx.householdId)) };
		},

		async get(ctx: MemberContext, id: string): Promise<Result<ExerciseDetail, NotFoundError>> {
			const entry = await catalogue.find(ctx.householdId, id);
			if (!entry) return err(notFound('exercise'));
			if (entry.source === 'library') return ok(entry);
			return ok({
				source: 'household',
				view: await view(entry.exercise),
				usage: await usage(ctx, entry.exercise.id)
			});
		},

		async create(
			ctx: MemberContext,
			input: HouseholdExerciseInput
		): Promise<Result<HouseholdExerciseView, ValidationError>> {
			const details = cleanHouseholdExercise({
				title: input.title ?? '',
				skillArea: input.skillArea ?? undefined,
				notes: input.notes ?? undefined
			});
			if (!details.ok) return details;
			const others = await own.list(ctx.householdId);
			const clash = duplicateTitle(details.value.title, others, library.all());
			if (clash) return invalid(clash);
			if (others.length >= HOUSEHOLD_EXERCISES_MAX) {
				return err(
					validationError(
						`A household can keep up to ${HOUSEHOLD_EXERCISES_MAX} of its own exercises. Delete one to add another.`
					)
				);
			}
			const exercise = await own.insert({
				id: ids.next(),
				householdId: ctx.householdId,
				createdBy: ctx.userId,
				updatedBy: ctx.userId,
				...details.value
			});
			log.info('own exercise added', { householdId: ctx.householdId, exerciseId: exercise.id });
			return ok(await view(exercise));
		},

		/**
		 * Changes the name, skill area or notes; `archived` archives it or brings it back. Archiving
		 * ends its series and cancels its planned sessions in the same transaction (D49).
		 */
		async update(
			ctx: PlannerContext,
			input: {
				id: string;
				expectedVersion: number;
				details: HouseholdExerciseInput;
				archived?: boolean | undefined;
			}
		): Promise<Result<HouseholdExerciseView, ValidationError | WriteFailure>> {
			const exercise = await findOwn(ctx, input.id);
			if (!exercise) return err(notFound('exercise'));
			const pick = <K extends 'skillArea' | 'notes'>(key: K) => {
				const given = input.details[key];
				return given === undefined ? exercise[key] : (given ?? undefined);
			};
			const details = cleanHouseholdExercise({
				title: input.details.title ?? exercise.title,
				skillArea: pick('skillArea'),
				notes: pick('notes')
			});
			if (!details.ok) return details;
			const clash = duplicateTitle(
				details.value.title,
				await own.list(ctx.householdId),
				library.all(),
				exercise.id
			);
			if (clash) return invalid(clash);
			const { title, skillArea, notes } = details.value;
			const archiving = input.archived === true && !exercise.archivedAt;
			const restoring = input.archived === false && !!exercise.archivedAt;
			const updated = await uow.run<HouseholdExercise, WriteFailure>(async () => {
				// Each key is set even when undefined, which is what removes a cleared field.
				const saved = await own.update(ctx.householdId, exercise.id, input.expectedVersion, {
					title,
					skillArea,
					notes,
					...(archiving && { archivedAt: clock.now() }),
					...(restoring && { archivedAt: undefined }),
					updatedBy: ctx.userId
				});
				if (!saved.ok || !archiving) return saved;
				const ended = await planner.exerciseArchived(ctx, exercise.id);
				return ended.ok ? saved : ended;
			});
			if (!updated.ok) return updated;
			const event = archiving
				? 'own exercise archived'
				: restoring
					? 'own exercise brought back'
					: 'own exercise changed';
			log.info(event, { householdId: ctx.householdId, exerciseId: exercise.id });
			return ok(await view(updated.value));
		},

		/** Deletes an own exercise nothing refers to; one that's been used is archived instead. */
		async remove(
			ctx: MemberContext,
			input: { id: string; expectedVersion: number }
		): Promise<Result<void, ConflictError | WriteFailure>> {
			const { id } = input;
			if (!isId(id)) return err(notFound('exercise'));
			const removed = await uow.run<void, ConflictError | WriteFailure>(async () => {
				if ((await usage(ctx, id)).used) {
					return err(
						conflictError(
							'This exercise has been planned, logged or made a goal, so archive it instead.'
						)
					);
				}
				return own.delete(ctx.householdId, id, input.expectedVersion);
			});
			if (removed.ok) {
				log.info('own exercise deleted', { householdId: ctx.householdId, exerciseId: id });
			}
			return removed;
		}
	};
}
