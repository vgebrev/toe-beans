import { describe, expect, it } from 'vitest';
import { createExercises } from '../application/exercises/exercises.js';
import { createPlanner } from '../application/planner/planner.js';
import { createSessionLogs } from '../application/training-log/session-logs.js';
import type { Exercise } from '../domain/exercise.js';
import { createIdGenerator, type Id } from '../domain/id.js';

import { manualClock } from '../testing/clock.js';
import { memoryDogs } from '../testing/dogs.js';
import { memoryHouseholdExercises } from '../testing/household-exercises.js';
import { silentLogger } from '../testing/logger.js';
import { memoryPlannedSessions, memoryTrainingPlans } from '../testing/planner.js';
import { memoryGoals } from '../testing/goals.js';
import { memorySessionLogs } from '../testing/session-logs.js';
import { directUnitOfWork, memoryUsers } from '../testing/auth.js';
import { memberViewer, noHousehold } from '../testing/viewers.js';
import { createExercisesHttp } from './exercises.js';

const at = new Date('2026-11-09T08:00:00Z');

const base: Exercise = {
	id: 'recall-basics',
	contentVersion: 2,
	title: 'Recall basics',
	skillArea: 'recall',
	goal: 'Comes when called.',
	setup: 'A quiet room.',
	steps: ['Call once.'],
	suggestedDurationMin: 5,
	successCriteria: 'Comes straight away.',
	ifStruggling: 'Get closer.',
	safetyNotes: 'Use a long line outdoors.',
	sources: [{ title: 'Recall', url: 'https://example.org/recall', kind: 'video' }],
	review: { by: 'Owner', at: '2026-11-09' },
	reviewedTerms: []
};
/** A copy without the given optional fields. */
const without = <T extends object, K extends keyof T>(o: T, ...keys: K[]): Omit<T, K> => {
	const copy = { ...o };
	for (const key of keys) delete copy[key];
	return copy;
};
const draft: Exercise = {
	...without(base, 'review', 'safetyNotes'),
	id: 'name-game',
	skillArea: 'name-recognition'
};

const viewer = memberViewer('h1');
const outsider = memberViewer('h2');

async function setup() {
	const clock = manualClock(at);
	const now = () => clock.now();
	const users = memoryUsers();
	await users.insert({
		id: 'u' as Id,
		identities: [],
		email: 'sam@example.com',
		displayName: 'Sam',
		displayNameSource: 'user',
		version: 1,
		createdAt: at,
		updatedAt: at
	});
	const ids = createIdGenerator(() => now().getTime());
	const dogs = memoryDogs(now);
	const dog = await dogs.insert({
		id: ids.next(),
		householdId: 'h1' as Id,
		name: 'Ripley',
		photo: { photoId: ids.next(), updatedAt: at },
		accent: 0
	});
	const ports = {
		exercises: {
			all: () => [draft, base],
			get: (id: string) => [draft, base].find((e) => e.id === id)
		},
		householdExercises: memoryHouseholdExercises(now),
		plans: memoryTrainingPlans(now),
		plannedSessions: memoryPlannedSessions(now),
		sessionLogs: memorySessionLogs(now),
		goals: memoryGoals(now),
		dogs,
		users,
		uow: directUnitOfWork,
		clock,
		ids,
		logger: silentLogger
	};
	const planner = createPlanner(ports);
	const http = createExercisesHttp(createExercises(ports, planner));
	const add = async (title = 'Stop at the kerb') =>
		(await http.create(viewer, { body: { title } })).body as { id: string; etag: string };
	return { http, ports, planner, logs: createSessionLogs(ports), dog, add };
}

describe('exercises http', () => {
	it('lists the library, marking drafts, and the household’s own', async () => {
		const { http, add } = await setup();
		const own = await add();
		const res = await http.list(viewer);
		expect(res.status).toBe(200);
		expect(res.headers['cache-control']).toBe('no-store');
		expect(res.body).toEqual({
			exercises: [
				{
					id: 'name-game',
					title: 'Recall basics',
					skillArea: 'name-recognition',
					goal: 'Comes when called.',
					suggestedDurationMin: 5,
					draft: true
				},
				expect.objectContaining({ id: 'recall-basics', draft: false })
			],
			own: [{ id: own.id, own: true, title: 'Stop at the kerb', archived: false, etag: '"1"' }]
		});
		expect(((await http.list(outsider)).body as { own: unknown[] }).own).toEqual([]);
	});

	it('is a 404 for someone with no household', async () => {
		const { http } = await setup();
		expect((await http.list(noHousehold)).status).toBe(404);
		expect((await http.get(noHousehold, { id: 'recall-basics' })).status).toBe(404);
	});

	it('gets a library exercise in full', async () => {
		const { http } = await setup();
		const res = await http.get(viewer, { id: 'recall-basics' });
		expect(res.status).toBe(200);
		expect(res.body).toMatchObject({
			contentVersion: 2,
			steps: ['Call once.'],
			safetyNotes: 'Use a long line outdoors.',
			sources: [{ kind: 'video' }],
			draft: false
		});
		expect(res.body).not.toHaveProperty('reviewedTerms');
		expect(res.body).not.toHaveProperty('own');
		expect((await http.get(viewer, { id: 'name-game' })).body).not.toHaveProperty('safetyNotes');
	});

	it('is a 404 problem for an unknown id', async () => {
		const { http } = await setup();
		const res = await http.get(viewer, { id: 'nope' });
		expect(res.status).toBe(404);
		expect(res.headers['content-type']).toBe('application/problem+json');
	});

	it('adds an own exercise with just a name, and answers with who added it', async () => {
		const { http } = await setup();
		const created = await http.create(viewer, {
			body: { title: '  Stop at   the kerb ', skillArea: null, notes: null }
		});
		expect(created).toMatchObject({
			status: 201,
			headers: { etag: '"1"' },
			body: {
				id: expect.any(String),
				own: true,
				title: 'Stop at the kerb',
				archived: false,
				createdBy: 'Sam',
				createdAt: at.toISOString(),
				updatedBy: 'Sam',
				usage: { logs: 0, planned: 0, used: false },
				etag: '"1"'
			}
		});
		expect(created.body).not.toHaveProperty('skillArea');
		expect(created.body).not.toHaveProperty('notes');
	});

	it('refuses a name the household or the library already has, whatever its case', async () => {
		const { http, add } = await setup();
		await add('Stop at the kerb');
		expect(await http.create(viewer, { body: { title: 'stop at the KERB' } })).toMatchObject({
			status: 400,
			body: {
				errors: { title: ['Your household already has an exercise called “Stop at the kerb”.'] }
			}
		});
		expect(await http.create(viewer, { body: { title: 'recall basics' } })).toMatchObject({
			status: 400,
			body: { errors: { title: ['The library already has an exercise called “Recall basics”.'] } }
		});
		// Another household's names are its own.
		expect((await http.create(outsider, { body: { title: 'Stop at the kerb' } })).status).toBe(201);
	});

	it('refuses a skill area that isn’t one of the nine, and unknown fields', async () => {
		const { http } = await setup();
		expect(
			await http.create(viewer, { body: { title: 'Wait', skillArea: 'juggling' } })
		).toMatchObject({ status: 400, body: { errors: { skillArea: expect.any(Array) } } });
		expect((await http.create(viewer, { body: { title: 'Wait', goal: 'x' } })).status).toBe(400);
	});

	it('edits with If-Match, clearing a field with null, and refuses a stale version', async () => {
		const { http, add } = await setup();
		const own = await add();
		const edited = await http.update(viewer, {
			id: own.id,
			ifMatch: own.etag,
			body: { skillArea: 'loose-leash', notes: 'Sit at every kerb.' }
		});
		expect(edited).toMatchObject({
			status: 200,
			headers: { etag: '"2"' },
			body: { skillArea: 'loose-leash', notes: 'Sit at every kerb.', etag: '"2"' }
		});
		expect(
			await http.update(viewer, { id: own.id, ifMatch: own.etag, body: { notes: null } })
		).toMatchObject({ status: 412 });
		const cleared = await http.update(viewer, {
			id: own.id,
			ifMatch: '"2"',
			body: { notes: null }
		});
		expect(cleared.body).not.toHaveProperty('notes');
		expect(await http.update(viewer, { id: own.id, ifMatch: null, body: {} })).toMatchObject({
			status: 428
		});
	});

	it('can’t write a library exercise, or another household’s own', async () => {
		const { http, add } = await setup();
		const own = await add();
		expect(
			(await http.update(viewer, { id: 'recall-basics', ifMatch: '"1"', body: { title: 'X' } }))
				.status
		).toBe(404);
		expect((await http.get(outsider, { id: own.id })).status).toBe(404);
		expect(
			(await http.update(outsider, { id: own.id, ifMatch: '"1"', body: { title: 'Mine' } })).status
		).toBe(404);
		expect((await http.remove(outsider, { id: own.id, ifMatch: '"1"' })).status).toBe(404);
		expect((await http.get(viewer, { id: own.id })).body).toMatchObject({
			title: 'Stop at the kerb'
		});
	});

	it('deletes one nothing refers to', async () => {
		const { http, add } = await setup();
		const own = await add();
		expect(await http.remove(viewer, { id: own.id, ifMatch: own.etag })).toMatchObject({
			status: 204
		});
		expect((await http.get(viewer, { id: own.id })).status).toBe(404);
	});

	it('archives rather than deletes one a goal names (D52)', async () => {
		const { http, ports, dog, add } = await setup();
		const own = await add();
		await ports.goals.insert({
			id: 'g1' as Id,
			householdId: 'h1' as Id,
			dogId: dog.id,
			exerciseId: own.id,
			stage: 'introduced',
			history: [],
			createdBy: 'u' as Id,
			updatedBy: 'u' as Id
		});
		expect((await http.get(viewer, { id: own.id })).body).toMatchObject({
			usage: { logs: 0, planned: 0, used: true }
		});
		expect(await http.remove(viewer, { id: own.id, ifMatch: own.etag })).toMatchObject({
			status: 409
		});
	});

	it('archives one that’s been planned instead, cancelling its sessions, and brings it back', async () => {
		const { http, planner, dog, add } = await setup();
		const own = await add();
		const scheduled = await planner.schedule(viewer.member, {
			dogId: dog.id,
			exerciseId: own.id,
			date: '2026-11-10',
			times: ['17:30'],
			repeat: { days: [1, 2, 3, 4, 5, 6, 7] }
		});
		expect(scheduled.ok).toBe(true);
		const page = await http.get(viewer, { id: own.id });
		// Every session of the series made so far, up to the planner's horizon.
		expect(page.body).toMatchObject({
			usage: { logs: 0, planned: expect.any(Number), used: true }
		});
		expect((page.body as { usage: { planned: number } }).usage.planned).toBeGreaterThan(7);

		expect(await http.remove(viewer, { id: own.id, ifMatch: own.etag })).toMatchObject({
			status: 409
		});

		const archived = await http.update(viewer, {
			id: own.id,
			ifMatch: own.etag,
			body: { archived: true }
		});
		expect(archived).toMatchObject({
			status: 200,
			body: { archived: true, usage: { planned: 0, used: true } }
		});
		const week = await planner.list(viewer.member, { from: '2026-11-10', to: '2026-11-16' });
		expect(week.ok && week.value.map((v) => v.session.status)).toEqual(
			Array.from({ length: 7 }, () => 'cancelled')
		);
		// Still named where it was planned.
		expect(week.ok && week.value[0]!.exercise).toMatchObject({
			title: 'Stop at the kerb',
			own: true,
			archived: true
		});
		// No longer offered for planning.
		const again = await planner.schedule(viewer.member, {
			dogId: dog.id,
			exerciseId: own.id,
			date: '2026-11-11',
			times: ['08:00']
		});
		expect(again).toMatchObject({
			ok: false,
			error: { fields: { exerciseId: expect.any(Array) } }
		});

		const back = await http.update(viewer, {
			id: own.id,
			ifMatch: '"2"',
			body: { archived: false }
		});
		expect(back).toMatchObject({ status: 200, body: { archived: false } });
		// Bringing it back doesn't plan the cancelled sessions again.
		const after = await planner.list(viewer.member, { from: '2026-11-10', to: '2026-11-16' });
		expect(after.ok && after.value.every((v) => v.session.status === 'cancelled')).toBe(true);
	});

	it('logs an own exercise like a library one, recording its version, and names it', async () => {
		const { http, logs, dog, add } = await setup();
		const own = await add();
		await http.update(viewer, { id: own.id, ifMatch: own.etag, body: { notes: 'Sit first.' } });
		const logged = await logs.create(viewer.member, { dogId: dog.id, exerciseId: own.id });
		expect(logged).toMatchObject({
			ok: true,
			value: {
				log: { exerciseId: own.id, exerciseContentVersion: 2, outcome: 'not_assessed' },
				exercise: { title: 'Stop at the kerb', own: true, archived: false }
			}
		});
		expect((await http.get(viewer, { id: own.id })).body).toMatchObject({
			usage: { logs: 1, planned: 0, used: true }
		});
		// Another household can't log it.
		expect(
			await logs.create(memberViewer('h2').member, { dogId: dog.id, exerciseId: own.id })
		).toMatchObject({ ok: false });
	});
});
