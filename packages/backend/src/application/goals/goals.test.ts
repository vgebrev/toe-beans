import { describe, expect, it } from 'vitest';
import type { Exercise } from '../../domain/exercise.js';
import { createIdGenerator, type Id } from '../../domain/id.js';
import type { Outcome } from '../../domain/session-log.js';
import type { User } from '../../domain/user.js';
import { memoryUsers } from '../../testing/auth.js';
import { manualClock } from '../../testing/clock.js';
import { memoryDogs } from '../../testing/dogs.js';
import { memoryGoals } from '../../testing/goals.js';
import { memoryHouseholdExercises } from '../../testing/household-exercises.js';
import { silentLogger } from '../../testing/logger.js';
import { memorySessionLogs } from '../../testing/session-logs.js';
import type { MemberContext } from '../auth/auth.js';
import { createGoals, RECENT_LOGS } from './goals.js';

const at = new Date('2026-11-30T08:00:00Z');
const person = (id: string, displayName: string): User => ({
	id: id as Id,
	identities: [],
	email: `${id}@example.com`,
	displayName,
	displayNameSource: 'user',
	version: 1,
	createdAt: at,
	updatedAt: at
});
const ctx = (userId: string, householdId = 'h1'): MemberContext => ({
	userId: userId as Id,
	householdId: householdId as Id,
	role: 'caregiver'
});
const sam = ctx('sam');
const alex = ctx('alex');
const outsider = ctx('out', 'h9');

const recall = {
	id: 'recall-basics',
	title: 'Recall basics',
	contentVersion: 1,
	skillArea: 'recall',
	successCriteria: 'Comes straight to you.',
	suggestedDurationMin: 5
} as Exercise;

async function setup() {
	const clock = manualClock(at);
	const now = () => clock.now();
	const users = memoryUsers();
	for (const u of [person('sam', 'Sam'), person('alex', 'Alex')]) await users.insert(u);
	const ids = createIdGenerator(() => now().getTime());
	const dogs = memoryDogs(now);
	const dog = (name: string, archivedAt?: Date) =>
		dogs.insert({
			id: ids.next(),
			householdId: 'h1' as Id,
			name,
			photo: { photoId: ids.next(), updatedAt: at },
			accent: 0,
			...(archivedAt && { archivedAt })
		});
	const ripley = await dog('Ripley');
	const old = await dog('Old', at);
	const householdExercises = memoryHouseholdExercises(now);
	const own = await householdExercises.insert({
		id: ids.next(),
		householdId: 'h1' as Id,
		title: 'Stop at the kerb',
		createdBy: 'sam' as Id,
		updatedBy: 'sam' as Id
	});
	const sessionLogs = memorySessionLogs(now);
	const goalRepo = memoryGoals(now);
	const logOf = (exerciseId: string, outcome: Outcome, minutesAgo: number, dogId = ripley.id) =>
		sessionLogs.insert({
			id: ids.next(),
			householdId: 'h1' as Id,
			dogId,
			exerciseId,
			exerciseContentVersion: 1,
			caregiverId: 'alex' as Id,
			updatedBy: 'alex' as Id,
			practisedAt: new Date(at.getTime() - minutesAgo * 60_000),
			outcome
		});
	const goals = createGoals({
		goals: goalRepo,
		dogs,
		sessionLogs,
		exercises: { all: () => [recall], get: (id) => (id === recall.id ? recall : undefined) },
		householdExercises,
		users,
		clock,
		ids,
		logger: silentLogger
	});
	return { clock, goals, goalRepo, householdExercises, ripley, old, own, logOf };
}

describe('goals', () => {
	it('sets a goal at Introduced, with its exercise, the first history entry and no practice yet', async () => {
		const { goals, ripley } = await setup();
		const set = await goals.create(sam, ripley.id, { exerciseId: 'recall-basics' });
		expect(set.ok && set.value).toMatchObject({
			goal: {
				dogId: ripley.id,
				exerciseId: 'recall-basics',
				stage: 'introduced',
				history: [{ event: 'started', stage: 'introduced', by: 'sam' }]
			},
			dog: { name: 'Ripley', archived: false },
			exercise: { title: 'Recall basics', own: false },
			successCriteria: 'Comes straight to you.',
			recent: []
		});
		expect(set.ok && set.value.name('sam' as Id)).toBe('Sam');
	});

	it('takes a household’s own exercise, not an archived one, and nothing outside the catalogue', async () => {
		const { goals, ripley, own, householdExercises } = await setup();
		const set = await goals.create(sam, ripley.id, { exerciseId: own.id, context: 'at the kerb' });
		expect(set.ok && set.value.exercise).toMatchObject({ own: true, title: 'Stop at the kerb' });
		expect(set.ok && set.value.successCriteria).toBeUndefined();
		expect(await goals.create(sam, ripley.id, { exerciseId: 'made-up' })).toMatchObject({
			ok: false,
			error: { kind: 'validation', fields: { exerciseId: [expect.any(String)] } }
		});
		const other = await householdExercises.insert({
			id: 'x' as Id,
			householdId: 'h1' as Id,
			title: 'Archived',
			createdBy: 'sam' as Id,
			updatedBy: 'sam' as Id,
			archivedAt: at
		});
		expect(await goals.create(sam, ripley.id, { exerciseId: other.id })).toMatchObject({
			ok: false
		});
	});

	it('keeps a dog to one goal per exercise', async () => {
		const { goals, ripley } = await setup();
		await goals.create(sam, ripley.id, { exerciseId: 'recall-basics' });
		expect(await goals.create(alex, ripley.id, { exerciseId: 'recall-basics' })).toEqual({
			ok: false,
			error: { kind: 'conflict', message: 'Ripley already has a goal for Recall basics.' }
		});
	});

	it('sets no goal for an archived dog, nor for another household’s', async () => {
		const { goals, ripley, old } = await setup();
		expect(await goals.create(sam, old.id, { exerciseId: 'recall-basics' })).toMatchObject({
			ok: false,
			error: { kind: 'validation' }
		});
		expect(await goals.create(outsider, ripley.id, { exerciseId: 'recall-basics' })).toMatchObject({
			ok: false,
			error: { kind: 'not-found' }
		});
	});

	it('shows the dog’s latest logs of the exercise, newest first, Not assessed and all', async () => {
		const { goals, ripley, old, logOf } = await setup();
		await goals.create(sam, ripley.id, { exerciseId: 'recall-basics' });
		for (let i = 0; i < 7; i++)
			await logOf('recall-basics', i === 0 ? 'not_assessed' : 'successful', i + 1);
		await logOf('name-game', 'successful', 0);
		await logOf('recall-basics', 'partial', 0, old.id);
		const listed = await goals.listForDog(sam, ripley.id);
		const recent = listed.ok ? listed.value[0]!.recent : [];
		expect(recent).toHaveLength(RECENT_LOGS);
		expect(recent.map((l) => l.outcome)).toEqual([
			'not_assessed',
			'successful',
			'successful',
			'successful',
			'successful'
		]);
		expect(listed.ok && listed.value[0]!.name('alex' as Id)).toBe('Alex');
	});

	it('changes a goal against its version, appending to its history, and never from outcomes', async () => {
		const { goals, ripley, logOf, clock } = await setup();
		const set = await goals.create(sam, ripley.id, { exerciseId: 'recall-basics' });
		const id = set.ok ? set.value.goal.id : '';
		await logOf('recall-basics', 'successful', 1);
		const unchanged = await goals.get(sam, id);
		expect(unchanged.ok && unchanged.value.goal.stage).toBe('introduced');
		clock.advance(60_000);
		const moved = await goals.update(alex, {
			id,
			expectedVersion: 1,
			changes: { stage: 'developing', context: 'in the kitchen' }
		});
		expect(moved.ok && moved.value.goal).toMatchObject({
			stage: 'developing',
			context: 'in the kitchen',
			updatedBy: 'alex',
			version: 2,
			history: [{ event: 'started' }, { event: 'changed', by: 'alex', stage: 'developing' }]
		});
		expect(
			await goals.update(sam, { id, expectedVersion: 1, changes: { stage: 'reliable' } })
		).toMatchObject({ ok: false, error: { kind: 'stale-version' } });
		expect(
			await goals.update(sam, { id, expectedVersion: 2, changes: { stage: 'developing' } })
		).toMatchObject({ ok: true, value: { goal: { version: 2 } } });
		expect(
			await goals.update(outsider, { id, expectedVersion: 2, changes: { stage: 'reliable' } })
		).toMatchObject({ ok: false, error: { kind: 'not-found' } });
	});

	it('ends, reopens and deletes a goal, and leaves logs alone', async () => {
		const { goals, ripley, logOf } = await setup();
		const set = await goals.create(sam, ripley.id, {
			exerciseId: 'recall-basics',
			stage: 'reliable'
		});
		const id = set.ok ? set.value.goal.id : '';
		await logOf('recall-basics', 'successful', 1);
		const achieved = await goals.update(sam, {
			id,
			expectedVersion: 1,
			changes: { ended: 'achieved' }
		});
		expect(achieved.ok && achieved.value.goal.ended).toMatchObject({ as: 'achieved', by: 'sam' });
		const reopened = await goals.update(alex, { id, expectedVersion: 2, changes: { ended: null } });
		expect(reopened.ok && reopened.value.goal).not.toHaveProperty('ended');
		expect(await goals.remove(outsider, { id, expectedVersion: 3 })).toMatchObject({ ok: false });
		expect(await goals.remove(sam, { id, expectedVersion: 3 })).toEqual({
			ok: true,
			value: undefined
		});
		expect(await goals.get(sam, id)).toMatchObject({ ok: false, error: { kind: 'not-found' } });
		const again = await goals.create(sam, ripley.id, { exerciseId: 'recall-basics' });
		expect(again.ok && again.value.recent).toHaveLength(1);
	});

	it('leaves the goals of an archived exercise as they are', async () => {
		const { goals, ripley, own, householdExercises } = await setup();
		const set = await goals.create(sam, ripley.id, { exerciseId: own.id });
		const id = set.ok ? set.value.goal.id : '';
		await householdExercises.update('h1' as Id, own.id, own.version, {
			archivedAt: at,
			updatedBy: 'sam' as Id
		});
		const read = await goals.get(sam, id);
		expect(read.ok && read.value.exercise?.archived).toBe(true);
		expect(
			await goals.update(sam, { id, expectedVersion: 1, changes: { stage: 'reliable' } })
		).toMatchObject({
			ok: false,
			error: { kind: 'validation', message: 'Bring Stop at the kerb back to change this goal.' }
		});
		expect(await goals.remove(sam, { id, expectedVersion: 1 })).toMatchObject({ ok: false });
	});

	it('lists every dog’s goal for an exercise', async () => {
		const { goals, ripley, goalRepo, old } = await setup();
		await goals.create(sam, ripley.id, { exerciseId: 'recall-basics' });
		await goalRepo.insert({
			id: 'g-old' as Id,
			householdId: 'h1' as Id,
			dogId: old.id,
			exerciseId: 'recall-basics',
			stage: 'reliable',
			history: [],
			createdBy: 'sam' as Id,
			updatedBy: 'sam' as Id
		});
		const listed = await goals.listForExercise(sam, 'recall-basics');
		expect(listed.map((v) => v.dog.name).sort()).toEqual(['Old', 'Ripley']);
		expect(listed.find((v) => v.dog.name === 'Old')?.dog.archived).toBe(true);
		expect(await goals.listForExercise(outsider, 'recall-basics')).toEqual([]);
	});
});
