import { beforeAll, describe, expect, it } from 'vitest';
import { useTestDatabase } from '../../../test/mongo.js';
import type { NewHouseholdExercise } from '../../application/ports/index.js';
import { createIdGenerator, type Id } from '../../domain/id.js';
import { manualClock } from '../../testing/clock.js';
import { householdIsolationSuite } from '../../testing/household-isolation.js';
import { HOUSEHOLD_EXERCISES, mongoHouseholdExercises } from './household-exercise-collection.js';
import { migrate, migrations } from './migrations/index.js';
import { mongoPlannedSessions, mongoTrainingPlans } from './planner-collections.js';
import { mongoSessionLogs } from './session-log-collection.js';

const db = useTestDatabase();
const ids = createIdGenerator(Date.now);
const at = new Date('2026-11-28T08:00:00Z');
const clock = manualClock(at);

beforeAll(async () => {
	await migrate(db.mongo.db, migrations, { clock: manualClock() });
});

const exercises = () => mongoHouseholdExercises(db.mongo.db, clock);

const newExercise = (
	householdId: Id,
	overrides: Partial<NewHouseholdExercise> = {}
): NewHouseholdExercise => {
	const by = ids.next();
	return {
		id: ids.next(),
		householdId,
		title: 'Stop at the kerb',
		createdBy: by,
		updatedBy: by,
		...overrides
	};
};

describe('mongoHouseholdExercises', () => {
	it('stores an exercise with the common fields and reads it back', async () => {
		const household = ids.next();
		const exercise = newExercise(household, { skillArea: 'loose-leash', notes: 'Sit first.' });
		const inserted = await exercises().insert(exercise);
		expect(inserted).toEqual({ ...exercise, version: 1, createdAt: at, updatedAt: at });
		expect(await exercises().findById(household, exercise.id)).toEqual(inserted);
		expect(await exercises().findByIds(household, [exercise.id])).toEqual([inserted]);
		expect(
			await db.mongo.db.collection(HOUSEHOLD_EXERCISES).findOne({ _id: exercise.id as never })
		).toMatchObject({ householdId: household, schemaVersion: 1 });
	});

	it('lists in the order they were added, archived ones too', async () => {
		const household = ids.next();
		const first = await exercises().insert(newExercise(household, { title: 'Wait' }));
		const second = await exercises().insert(
			newExercise(household, { title: 'Find it', archivedAt: at })
		);
		expect((await exercises().list(household)).map((e) => e.id)).toEqual([first.id, second.id]);
	});

	it('updates at the expected version, removing fields set to undefined', async () => {
		const household = ids.next();
		const exercise = await exercises().insert(newExercise(household, { notes: 'Sit first.' }));
		const editor = ids.next();
		const updated = await exercises().update(household, exercise.id, 1, {
			notes: undefined,
			archivedAt: at,
			updatedBy: editor
		});
		expect(updated).toMatchObject({
			ok: true,
			value: { archivedAt: at, updatedBy: editor, version: 2 }
		});
		expect(updated.ok && updated.value).not.toHaveProperty('notes');
		expect(
			await exercises().update(household, exercise.id, 1, { title: 'Late', updatedBy: editor })
		).toEqual({ ok: false, error: { kind: 'stale-version' } });
	});

	it('deletes at the expected version only', async () => {
		const household = ids.next();
		const exercise = await exercises().insert(newExercise(household));
		expect(await exercises().delete(household, exercise.id, 2)).toEqual({
			ok: false,
			error: { kind: 'stale-version' }
		});
		expect(await exercises().delete(household, exercise.id, 1)).toEqual({
			ok: true,
			value: undefined
		});
		expect(await exercises().findById(household, exercise.id)).toBeNull();
	});
});

describe('what refers to an exercise (D49)', () => {
	it('counts series, sessions and logs of it in the household, and cancels its planned sessions', async () => {
		const household = ids.next();
		const other = ids.next();
		const exerciseId = ids.next();
		const by = ids.next();
		const dogId = ids.next();
		const plans = mongoTrainingPlans(db.mongo.db, clock);
		const sessions = mongoPlannedSessions(db.mongo.db, clock);
		const logs = mongoSessionLogs(db.mongo.db, clock);
		const session = (householdId: Id, status: 'planned' | 'skipped') =>
			sessions.insert({
				id: ids.next(),
				householdId,
				dogId,
				exerciseId,
				scheduledAt: at,
				status,
				updatedBy: by
			});
		await session(household, 'planned');
		await session(household, 'skipped');
		await session(other, 'planned');
		await plans.insert({
			id: ids.next(),
			householdId: household,
			dogId,
			exerciseId,
			startDate: '2026-11-28' as never,
			times: ['08:00' as never],
			days: [1],
			horizon: '2026-11-27' as never,
			updatedBy: by
		});
		const log = await logs.insert({
			id: ids.next(),
			householdId: household,
			dogId,
			exerciseId,
			exerciseContentVersion: 1,
			practisedAt: at,
			outcome: 'not_assessed',
			caregiverId: by,
			updatedBy: by
		});
		await logs.insert({ ...log, id: ids.next() });
		await logs.softDelete(household, log.id, 1, by);

		expect(await plans.countForExercise(household, exerciseId)).toBe(1);
		expect(await sessions.countForExercise(household, exerciseId)).toEqual({
			total: 2,
			planned: 1
		});
		expect(await logs.countForExercise(household, exerciseId)).toEqual({ live: 1, deleted: 1 });

		expect(await sessions.cancelPlannedForExercise(household, exerciseId, by)).toBe(1);
		expect(await sessions.countForExercise(household, exerciseId)).toEqual({
			total: 2,
			planned: 0
		});
		// Another household's session of the same ID is untouched.
		expect(await sessions.countForExercise(other, exerciseId)).toEqual({ total: 1, planned: 1 });
	});
});

householdIsolationSuite('mongoHouseholdExercises', () => {
	const repo = exercises();
	const version = async (id: Id) =>
		(await db.mongo.db.collection(HOUSEHOLD_EXERCISES).findOne({ _id: id as never }))!
			.version as number;
	return {
		async create(householdId) {
			return (await repo.insert(newExercise(householdId))).id;
		},
		read: (householdId, id) => repo.findById(householdId, id),
		list: async (householdId) => (await repo.list(householdId)).map((e) => e.id),
		update: async (householdId, id) =>
			repo.update(householdId, id, await version(id), { title: 'Taken', updatedBy: id }),
		remove: async (householdId, id) => repo.delete(householdId, id, await version(id))
	};
});
