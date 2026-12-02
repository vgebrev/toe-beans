import { describe, expect, it } from 'vitest';
import { StarterPlan } from '@toe-beans/contracts';
import { createStarterPlans } from '../application/starter-plan/starter-plan.js';
import type { PlainDate } from '../domain/calendar.js';
import type { Exercise } from '../domain/exercise.js';
import { createIdGenerator, type Id } from '../domain/id.js';
import { memoryCareTasks } from '../testing/care-tasks.js';
import { manualClock } from '../testing/clock.js';
import { memoryDogs } from '../testing/dogs.js';
import { memoryGoals } from '../testing/goals.js';
import { memorySessionLogs } from '../testing/session-logs.js';
import { memorySuggestionDismissals } from '../testing/suggestion-dismissals.js';
import { memberViewer, noHousehold } from '../testing/viewers.js';
import { createStarterPlanHttp } from './starter-plan.js';

const at = new Date('2026-12-01T10:00:00Z');
const viewer = memberViewer('h1', 'Africa/Johannesburg');
const outsider = memberViewer('h2', 'Africa/Johannesburg');

const exercise = (id: string, early: boolean, reviewed: boolean): Exercise => ({
	id,
	contentVersion: 1,
	title: `Title of ${id}`,
	skillArea: 'cats',
	goal: 'g',
	setup: 's',
	steps: ['a'],
	suggestedDurationMin: 4,
	successCriteria: 'c',
	ifStruggling: 'i',
	sources: [{ title: 't', url: 'https://example.org', kind: 'article' }],
	reviewedTerms: [],
	plan: {
		fromWeeks: 8,
		after: [],
		early,
		why: 'Why.',
		...(reviewed && { review: { by: 'Trainer', at: '2026-12-02' } })
	}
});

async function setup() {
	const clock = manualClock(at);
	const now = () => clock.now();
	const ids = createIdGenerator(() => now().getTime());
	const dogs = memoryDogs(now);
	const dog = await dogs.insert({
		id: ids.next(),
		householdId: 'h1' as Id,
		name: 'Rosie',
		photo: { photoId: ids.next(), updatedAt: at },
		accent: 0,
		birth: { date: '2026-09-29' as PlainDate, precision: 'month' }
	});
	const library = [exercise('cat', true, true), exercise('mat', false, false)];
	const http = createStarterPlanHttp(
		createStarterPlans({
			dogs,
			goals: memoryGoals(now),
			sessionLogs: memorySessionLogs(now),
			careTasks: memoryCareTasks(now),
			exercises: { all: () => library, get: (id) => library.find((e) => e.id === id) },
			checkpoints: {
				all: () => [
					{
						id: 'parasites',
						title: 'Worms, ticks and fleas',
						category: 'parasite_prevention',
						fromWeeks: 0,
						text: 'Ask your vet.',
						sources: []
					}
				]
			},
			suggestionDismissals: memorySuggestionDismissals(),
			clock,
			ids
		})
	);
	return { http, dog };
}

describe('starter plan http', () => {
	it("answers a dog's plan in the contract's shape", async () => {
		const { http, dog } = await setup();
		const response = await http.get(viewer, { dogId: dog.id });
		expect(response.status).toBe(200);
		expect(StarterPlan.parse(response.body)).toEqual({
			dog: { id: dog.id, name: 'Rosie', archived: false },
			ageWeeks: 9,
			exercises: [
				{
					key: 'exercise:cat',
					id: 'cat',
					title: 'Title of cat',
					skillArea: 'cats',
					minutes: 4,
					why: 'Why.',
					early: true,
					draft: false
				},
				expect.objectContaining({ key: 'exercise:mat', early: false, draft: true })
			],
			checkpoints: [
				{
					key: 'checkpoint:parasites',
					id: 'parasites',
					title: 'Worms, ticks and fleas',
					category: 'parasite_prevention',
					text: 'Ask your vet.',
					draft: true
				}
			],
			dismissed: []
		});
	});

	it('dismisses and restores, answering the plan as it now is', async () => {
		const { http, dog } = await setup();
		const dismissed = await http.dismiss(viewer, { dogId: dog.id, key: 'checkpoint:parasites' });
		expect(dismissed.status).toBe(200);
		expect(StarterPlan.parse(dismissed.body)).toMatchObject({
			checkpoints: [],
			dismissed: [{ key: 'checkpoint:parasites', title: 'Worms, ticks and fleas' }]
		});
		const restored = await http.restore(viewer, { dogId: dog.id, key: 'checkpoint:parasites' });
		expect(StarterPlan.parse(restored.body).dismissed).toEqual([]);
		expect((await http.dismiss(viewer, { dogId: dog.id, key: 'nope' })).status).toBe(400);
	});

	it('is a 404 outside the household or without one', async () => {
		const { http, dog } = await setup();
		expect((await http.get(outsider, { dogId: dog.id })).status).toBe(404);
		expect((await http.dismiss(outsider, { dogId: dog.id, key: 'exercise:cat' })).status).toBe(404);
		expect((await http.get(noHousehold, { dogId: dog.id })).status).toBe(404);
	});
});
