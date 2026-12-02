import { describe, expect, it } from 'vitest';
import type { PlainDate } from '../../domain/calendar.js';
import type { CareCategory, CareStatus } from '../../domain/care-task.js';
import type { Exercise } from '../../domain/exercise.js';
import { createIdGenerator, type Id } from '../../domain/id.js';
import type { Result } from '../../domain/result.js';
import type { CareCheckpoint } from '../../domain/starter-plan.js';
import { memoryCareTasks } from '../../testing/care-tasks.js';
import { manualClock } from '../../testing/clock.js';
import { memoryDogs } from '../../testing/dogs.js';
import { memoryGoals } from '../../testing/goals.js';
import { memorySessionLogs } from '../../testing/session-logs.js';
import { memorySuggestionDismissals } from '../../testing/suggestion-dismissals.js';
import type { PlannerContext } from '../auth/auth.js';
import { createStarterPlans, type StarterPlanView } from './starter-plan.js';

// 1 Dec 2026, 12:00 in Johannesburg.
const at = new Date('2026-12-01T10:00:00Z');
const ctx = (householdId = 'h1'): PlannerContext => ({
	userId: 'sam' as Id,
	householdId: householdId as Id,
	role: 'caregiver',
	timeZone: 'Africa/Johannesburg'
});

const exercise = (id: string, after: string[] = []): Exercise => ({
	id,
	contentVersion: 1,
	title: id,
	skillArea: 'recall',
	goal: 'g',
	setup: 's',
	steps: ['a'],
	suggestedDurationMin: 5,
	successCriteria: 'c',
	ifStruggling: 'i',
	sources: [{ title: 't', url: 'https://example.org', kind: 'article' }],
	reviewedTerms: [],
	plan: { fromWeeks: 8, after, early: false, why: 'Why.' }
});
const library = [exercise('name-game'), exercise('recall', ['name-game']), exercise('settle')];
const prompts: CareCheckpoint[] = [
	{
		id: 'puppy-class',
		title: 'A puppy class',
		category: 'puppy_school',
		fromWeeks: 7,
		untilWeeks: 20,
		text: 'Ask your vet.',
		sources: []
	}
];

async function setup() {
	const clock = manualClock(at);
	const now = () => clock.now();
	const ids = createIdGenerator(() => now().getTime());
	const dogs = memoryDogs(now);
	const dog = (name: string, extra: { householdId?: string; archivedAt?: Date } = {}) =>
		dogs.insert({
			id: ids.next(),
			householdId: (extra.householdId ?? 'h1') as Id,
			name,
			photo: { photoId: ids.next(), updatedAt: at },
			accent: 0,
			birth: { date: '2026-09-29' as PlainDate, precision: 'day' }, // 9 weeks old
			...(extra.archivedAt && { archivedAt: extra.archivedAt })
		});
	const rosie = await dog('Rosie');
	const goals = memoryGoals(now);
	const sessionLogs = memorySessionLogs(now);
	const careTasks = memoryCareTasks(now);
	const suggestionDismissals = memorySuggestionDismissals();
	const plans = createStarterPlans({
		dogs,
		goals,
		sessionLogs,
		careTasks,
		exercises: { all: () => library, get: (id) => library.find((e) => e.id === id) },
		checkpoints: { all: () => prompts },
		suggestionDismissals,
		clock,
		ids
	});
	const careOf = (dogId: Id, category: CareCategory, status: CareStatus) =>
		careTasks.insert({
			id: ids.next(),
			householdId: 'h1' as Id,
			dogId,
			category,
			title: 'Puppy school',
			dueDate: '2026-11-28' as PlainDate,
			status,
			...(status === 'completed' && { completedOn: '2026-11-28' as PlainDate }),
			history: [],
			createdBy: 'sam' as Id,
			updatedBy: 'sam' as Id
		});
	return { plans, rosie, dog, goals, sessionLogs, careOf, suggestionDismissals, ids };
}

const titles = (r: Result<StarterPlanView, unknown>) => {
	if (!r.ok) throw new Error('expected a plan');
	return {
		exercises: r.value.exercises.map((s) => s.exercise.id),
		checkpoints: r.value.checkpoints.map((s) => s.checkpoint.id),
		dismissed: r.value.dismissed.map((d) =>
			d.kind === 'exercise' ? d.exercise.id : d.checkpoint.id
		)
	};
};

describe('starterPlans.get', () => {
	it('suggests for the dog’s age on the household’s calendar', async () => {
		const { plans, rosie } = await setup();
		const result = await plans.get(ctx(), rosie.id);
		expect(result).toMatchObject({ ok: true, value: { ageWeeks: 9, dog: { name: 'Rosie' } } });
		expect(titles(result)).toEqual({
			exercises: ['name-game', 'settle'],
			checkpoints: ['puppy-class'],
			dismissed: []
		});
	});

	it('counts a goal or a log as started, and care of the kind as covering a prompt', async () => {
		const { plans, rosie, goals, sessionLogs, careOf, ids } = await setup();
		await goals.insert({
			id: ids.next(),
			householdId: 'h1' as Id,
			dogId: rosie.id,
			exerciseId: 'settle',
			stage: 'introduced',
			history: [],
			createdBy: 'sam' as Id,
			updatedBy: 'sam' as Id
		});
		await sessionLogs.insert({
			id: ids.next(),
			householdId: 'h1' as Id,
			dogId: rosie.id,
			exerciseId: 'name-game',
			exerciseContentVersion: 1,
			caregiverId: 'sam' as Id,
			updatedBy: 'sam' as Id,
			practisedAt: at,
			outcome: 'not_assessed'
		});
		await careOf(rosie.id, 'puppy_school', 'completed');
		expect(titles(await plans.get(ctx(), rosie.id))).toEqual({
			exercises: ['recall'],
			checkpoints: [],
			dismissed: []
		});
	});

	it('doesn’t count a cancelled care task, or another dog’s', async () => {
		const { plans, rosie, dog, careOf } = await setup();
		const miso = await dog('Miso');
		await careOf(rosie.id, 'puppy_school', 'cancelled');
		await careOf(miso.id, 'puppy_school', 'upcoming');
		expect(titles(await plans.get(ctx(), rosie.id)).checkpoints).toEqual(['puppy-class']);
		expect(titles(await plans.get(ctx(), miso.id)).checkpoints).toEqual([]);
	});

	it('is a 404 for another household’s dog or a bad ID', async () => {
		const { plans, rosie } = await setup();
		expect(await plans.get(ctx('h2'), rosie.id)).toEqual({
			ok: false,
			error: { kind: 'not-found', resource: 'dog' }
		});
		expect(await plans.get(ctx(), 'nope')).toMatchObject({ ok: false });
	});
});

describe('starterPlans.dismiss and restore', () => {
	it('sets a suggestion aside for that dog only, and brings it back', async () => {
		const { plans, rosie, dog } = await setup();
		const miso = await dog('Miso');
		const dismissed = await plans.dismiss(ctx(), rosie.id, 'exercise:settle');
		expect(titles(dismissed)).toEqual({
			exercises: ['name-game'],
			checkpoints: ['puppy-class'],
			dismissed: ['settle']
		});
		// Twice is the same as once
		expect(titles(await plans.dismiss(ctx(), rosie.id, 'exercise:settle')).dismissed).toEqual([
			'settle'
		]);
		expect(titles(await plans.get(ctx(), miso.id)).exercises).toContain('settle');
		expect(titles(await plans.restore(ctx(), rosie.id, 'exercise:settle')).exercises).toEqual([
			'name-game',
			'settle'
		]);
	});

	it('refuses a key that names nothing in the plan', async () => {
		const { plans, rosie, suggestionDismissals } = await setup();
		for (const key of ['exercise:nope', 'goal:settle', 'checkpoint:settle']) {
			expect(await plans.dismiss(ctx(), rosie.id, key)).toMatchObject({
				ok: false,
				error: { kind: 'validation' }
			});
		}
		expect(suggestionDismissals.all()).toEqual([]);
	});

	it('leaves an archived dog’s plan as it is, and another household’s dog alone', async () => {
		const { plans, dog, rosie, suggestionDismissals } = await setup();
		const old = await dog('Old', { archivedAt: at });
		expect(await plans.dismiss(ctx(), old.id, 'exercise:settle')).toMatchObject({
			ok: false,
			error: { kind: 'validation', message: 'Bring Old back to change their plan.' }
		});
		expect(await plans.dismiss(ctx('h2'), rosie.id, 'exercise:settle')).toMatchObject({
			ok: false,
			error: { kind: 'not-found' }
		});
		expect(suggestionDismissals.all()).toEqual([]);
	});
});
