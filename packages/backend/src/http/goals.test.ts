import { describe, expect, it } from 'vitest';
import { createGoals } from '../application/goals/goals.js';
import type { Exercise } from '../domain/exercise.js';
import { createIdGenerator, type Id } from '../domain/id.js';
import { memoryUsers } from '../testing/auth.js';
import { manualClock } from '../testing/clock.js';
import { memoryDogs } from '../testing/dogs.js';
import { memoryGoals } from '../testing/goals.js';
import { memoryHouseholdExercises } from '../testing/household-exercises.js';
import { silentLogger } from '../testing/logger.js';
import { memorySessionLogs } from '../testing/session-logs.js';
import { memberViewer, noHousehold } from '../testing/viewers.js';
import { createGoalsHttp } from './goals.js';

const at = new Date('2026-11-30T08:00:00Z');
const viewer = memberViewer('h1');
const outsider = memberViewer('h2');
const recall = {
	id: 'recall-basics',
	title: 'Recall basics',
	contentVersion: 1,
	successCriteria: 'Comes straight to you.'
} as Exercise;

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
	const sessionLogs = memorySessionLogs(now);
	await sessionLogs.insert({
		id: ids.next(),
		householdId: 'h1' as Id,
		dogId: dog.id,
		exerciseId: 'recall-basics',
		exerciseContentVersion: 1,
		caregiverId: 'u' as Id,
		updatedBy: 'u' as Id,
		practisedAt: at,
		outcome: 'not_assessed',
		notes: 'Came from the gate'
	});
	const http = createGoalsHttp(
		createGoals({
			goals: memoryGoals(now),
			dogs,
			sessionLogs,
			exercises: { all: () => [recall], get: (id) => (id === recall.id ? recall : undefined) },
			householdExercises: memoryHouseholdExercises(now),
			users,
			clock,
			ids,
			logger: silentLogger
		})
	);
	return { http, dog };
}

describe('goals http', () => {
	it('sets a goal under the dog and shows it with its practice, history and names', async () => {
		const { http, dog } = await setup();
		const created = await http.create(viewer, {
			dogId: dog.id,
			body: { exerciseId: 'recall-basics', context: 'in the kitchen' }
		});
		expect(created).toMatchObject({
			status: 201,
			headers: { etag: '"1"' },
			body: {
				dog: { id: dog.id, name: 'Ripley', archived: false },
				exercise: {
					id: 'recall-basics',
					title: 'Recall basics',
					own: false,
					archived: false,
					successCriteria: 'Comes straight to you.'
				},
				stage: 'introduced',
				context: 'in the kitchen',
				history: [{ event: 'started', by: 'Sam', stage: 'introduced', context: 'in the kitchen' }],
				recent: [
					{
						outcome: 'not_assessed',
						by: 'Sam',
						practisedAt: at.toISOString(),
						notes: 'Came from the gate'
					}
				],
				etag: '"1"'
			}
		});
		expect(await http.listForDog(viewer, { dogId: dog.id })).toMatchObject({
			status: 200,
			body: { goals: [{ stage: 'introduced' }] }
		});
		expect(await http.listForExercise(viewer, { exerciseId: 'recall-basics' })).toMatchObject({
			body: { goals: [{ dog: { name: 'Ripley' } }] }
		});
		expect(await http.listForExercise(viewer, { exerciseId: null })).toMatchObject({
			body: { goals: [] }
		});
	});

	it('changes, ends and deletes a goal against its ETag, history newest first', async () => {
		const { http, dog } = await setup();
		const { id } = (
			await http.create(viewer, { dogId: dog.id, body: { exerciseId: 'recall-basics' } })
		).body as { id: string };
		expect(
			await http.update(viewer, { id, ifMatch: null, body: { stage: 'reliable' } })
		).toMatchObject({
			status: 428
		});
		const changed = await http.update(viewer, { id, ifMatch: '"1"', body: { stage: 'reliable' } });
		expect(changed).toMatchObject({
			status: 200,
			body: { stage: 'reliable', history: [{ event: 'changed' }, { event: 'started' }] }
		});
		expect(
			await http.update(viewer, { id, ifMatch: '"1"', body: { stage: 'developing' } })
		).toMatchObject({
			status: 412
		});
		expect(
			await http.update(viewer, { id, ifMatch: '"2"', body: { ended: 'achieved' } })
		).toMatchObject({ status: 200, body: { ended: { as: 'achieved', by: 'Sam' } } });
		expect(
			await http.update(viewer, { id, ifMatch: '"3"', body: { stage: 'introduced', extra: 1 } })
		).toMatchObject({ status: 400 });
		expect(await http.remove(viewer, { id, ifMatch: '"3"' })).toMatchObject({ status: 204 });
		expect(await http.get(viewer, { id })).toMatchObject({ status: 404 });
	});

	it('refuses a second goal for the same exercise, and keeps goals to the household (scenario 9)', async () => {
		const { http, dog } = await setup();
		const { id } = (
			await http.create(viewer, { dogId: dog.id, body: { exerciseId: 'recall-basics' } })
		).body as { id: string };
		expect(
			await http.create(viewer, { dogId: dog.id, body: { exerciseId: 'recall-basics' } })
		).toMatchObject({ status: 409 });
		expect(await http.get(outsider, { id })).toMatchObject({ status: 404 });
		expect(
			await http.update(outsider, { id, ifMatch: '"1"', body: { stage: 'reliable' } })
		).toMatchObject({
			status: 404
		});
		expect(await http.remove(outsider, { id, ifMatch: '"1"' })).toMatchObject({ status: 404 });
		expect(await http.listForDog(outsider, { dogId: dog.id })).toMatchObject({ status: 404 });
		expect(
			await http.create(outsider, { dogId: dog.id, body: { exerciseId: 'recall-basics' } })
		).toMatchObject({ status: 404 });
		expect(await http.listForExercise(outsider, { exerciseId: 'recall-basics' })).toMatchObject({
			body: { goals: [] }
		});
		expect(await http.listForDog(noHousehold, { dogId: dog.id })).toMatchObject({ status: 404 });
	});
});
