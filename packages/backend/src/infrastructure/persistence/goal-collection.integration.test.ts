import { beforeAll, describe, expect, it } from 'vitest';
import { useTestDatabase } from '../../../test/mongo.js';
import type { NewGoal } from '../../application/ports/index.js';
import { createIdGenerator, type Id } from '../../domain/id.js';
import type { Outcome } from '../../domain/session-log.js';
import { manualClock } from '../../testing/clock.js';
import { householdIsolationSuite } from '../../testing/household-isolation.js';
import { GOALS, mongoGoals } from './goal-collection.js';
import { migrate, migrations } from './migrations/index.js';
import { SESSION_LOGS, mongoSessionLogs } from './session-log-collection.js';

const db = useTestDatabase();
const ids = createIdGenerator(Date.now);
const at = new Date('2026-11-30T08:00:00Z');
const clock = manualClock(at);

beforeAll(async () => {
	await migrate(db.mongo.db, migrations, { clock: manualClock() });
});

const goals = () => mongoGoals(db.mongo.db, clock);

const newGoal = (householdId: Id, overrides: Partial<NewGoal> = {}): NewGoal => ({
	id: ids.next(),
	householdId,
	dogId: ids.next(),
	exerciseId: 'recall-basics',
	stage: 'introduced',
	history: [{ at, by: 'u' as Id, event: 'started', stage: 'introduced' }],
	createdBy: 'u' as Id,
	updatedBy: 'u' as Id,
	...overrides
});

const version = async (id: Id) =>
	(await db.mongo.db.collection(GOALS).findOne({ _id: id as never }))!.version as number;

describe('mongoGoals', () => {
	it('stores a goal with the common fields, and changes it at its version', async () => {
		const household = ids.next();
		const goal = newGoal(household, { context: 'in the kitchen' });
		expect(await goals().insert(goal)).toEqual({
			...goal,
			version: 1,
			createdAt: at,
			updatedAt: at
		});
		expect(await db.mongo.db.collection(GOALS).findOne({ _id: goal.id as never })).toMatchObject({
			householdId: household,
			schemaVersion: 1
		});
		const changed = await goals().update(household, goal.id, 1, {
			stage: 'developing',
			context: undefined,
			ended: undefined,
			history: [...goal.history, { at, by: 'u' as Id, event: 'changed', stage: 'developing' }],
			updatedBy: 'u' as Id
		});
		expect(changed.ok && changed.value).toMatchObject({ stage: 'developing', version: 2 });
		expect(changed.ok && changed.value).not.toHaveProperty('context');
		expect(changed.ok && changed.value.history).toHaveLength(2);
		expect(
			await goals().update(household, goal.id, 1, { ...goal, ended: undefined, context: undefined })
		).toMatchObject({
			ok: false,
			error: { kind: 'stale-version' }
		});
	});

	it('keeps a dog to one goal per exercise', async () => {
		const household = ids.next();
		const first = newGoal(household);
		await goals().insert(first);
		expect(await goals().insert(newGoal(household, { dogId: first.dogId }))).toBeNull();
		expect(
			await goals().insert(newGoal(household, { dogId: first.dogId, exerciseId: 'name-game' }))
		).not.toBeNull();
		expect(await goals().countForDog(household, first.dogId)).toBe(2);
		expect(await goals().countForExercise(household, 'name-game')).toBe(1);
		expect(await goals().findForDogAndExercise(household, first.dogId, 'name-game')).toMatchObject({
			exerciseId: 'name-game'
		});
		expect((await goals().listForExercise(household, 'recall-basics')).map((g) => g.id)).toEqual([
			first.id
		]);
	});
});

describe('mongoSessionLogs.recentForDog', () => {
	it('reads the dog’s latest logs of each exercise from the index, deleted ones left out', async () => {
		const logs = mongoSessionLogs(db.mongo.db, clock);
		const household = ids.next();
		const dog = ids.next();
		const log = (
			exerciseId: string,
			minutesAgo: number,
			outcome: Outcome = 'successful',
			dogId = dog
		) =>
			logs.insert({
				id: ids.next(),
				householdId: household,
				dogId,
				exerciseId,
				exerciseContentVersion: 1,
				caregiverId: 'u' as Id,
				updatedBy: 'u' as Id,
				practisedAt: new Date(at.getTime() - minutesAgo * 60_000),
				outcome
			});
		for (let i = 1; i <= 7; i++) await log('recall-basics', i);
		const gone = await log('recall-basics', 0, 'partial');
		await logs.softDelete(household, gone.id, 1, 'u' as Id);
		await log('name-game', 3.5, 'not_assessed');
		await log('settle-on-a-mat', 0);
		await log('recall-basics', 0, 'not_yet', ids.next());
		const recent = await logs.recentForDog(household, dog, ['recall-basics', 'name-game'], 5);
		const minutesAgo = (l: { practisedAt: Date }) =>
			(at.getTime() - l.practisedAt.getTime()) / 60_000;
		expect(recent.map((l) => [l.exerciseId, minutesAgo(l)])).toEqual([
			['recall-basics', 1],
			['recall-basics', 2],
			['recall-basics', 3],
			['name-game', 3.5],
			['recall-basics', 4],
			['recall-basics', 5]
		]);
		expect(await logs.recentForDog(household, dog, [], 5)).toEqual([]);
		expect(await logs.recentForDog(ids.next(), dog, ['recall-basics'], 5)).toEqual([]);

		const plan = await db.mongo.db
			.collection(SESSION_LOGS)
			.find({ householdId: household, dogId: dog, exerciseId: { $in: ['recall-basics'] } })
			.sort({ practisedAt: -1 })
			.explain();
		expect(JSON.stringify(plan.queryPlanner.winningPlan)).toContain('practisedAt_-1');
	});
});

householdIsolationSuite('mongoGoals', () => {
	const repo = goals();
	const dogId = ids.next();
	return {
		create: async (householdId) =>
			(await repo.insert(newGoal(householdId, { dogId, exerciseId: ids.next() })))!.id,
		read: (householdId, id) => repo.findById(householdId, id),
		list: async (householdId) => (await repo.listForDog(householdId, dogId)).map((g) => g.id),
		update: async (householdId, id) =>
			repo.update(householdId, id, await version(id), {
				stage: 'reliable',
				context: undefined,
				ended: undefined,
				history: [],
				updatedBy: id
			}),
		remove: async (householdId, id) => repo.delete(householdId, id, await version(id))
	};
});
