import { describe, expect, it } from 'vitest';
import type { PlainDate } from './calendar.js';
import type { Exercise, ExercisePlan } from './exercise.js';
import {
	ageInWeeks,
	checkpointProblems,
	isSuggestionKey,
	starterPlan,
	type CareCheckpoint,
	type StarterPlanInput
} from './starter-plan.js';

const reviewed = { by: 'Trainer', at: '2026-12-02' };

const exercise = (id: string, plan?: Partial<ExercisePlan>): Exercise => ({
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
	...(plan && {
		plan: { fromWeeks: 8, after: [], early: false, why: 'Why.', review: reviewed, ...plan }
	})
});

const checkpoint = (id: string, c: Partial<CareCheckpoint> = {}): CareCheckpoint => ({
	id,
	title: id,
	category: 'vet_appointment',
	fromWeeks: 0,
	text: 'Ask your vet.',
	sources: [],
	review: reviewed,
	...c
});

const today = '2026-12-01' as PlainDate;
/** Born `weeks` weeks before today. */
const bornWeeksAgo = (weeks: number) => ({
	date: new Date(Date.parse(today) - weeks * 7 * 86_400_000)
		.toISOString()
		.slice(0, 10) as PlainDate,
	precision: 'day' as const
});

const plan = (input: Partial<StarterPlanInput>) =>
	starterPlan({
		today,
		exercises: [],
		checkpoints: [],
		started: new Set(),
		care: [],
		dismissed: new Set(),
		...input
	});

const ids = (p: ReturnType<typeof plan>) => ({
	exercises: p.exercises.map((s) => s.exercise.id),
	checkpoints: p.checkpoints.map((s) => s.checkpoint.id)
});

describe('ageInWeeks', () => {
	it('counts whole weeks from the birth date, and is undefined without one', () => {
		expect(ageInWeeks(bornWeeksAgo(10), today)).toBe(10);
		expect(ageInWeeks({ date: '2026-11-25' as PlainDate, precision: 'day' }, today)).toBe(0);
		expect(ageInWeeks(undefined, today)).toBeUndefined();
	});
});

describe('starterPlan: exercises', () => {
	const library = [
		exercise('name-game', {}),
		exercise('recall', { after: ['name-game'] }),
		exercise('stop-go', { fromWeeks: 12 }),
		exercise('cat', { early: true }),
		exercise('untagged')
	];

	it('suggests tagged exercises the dog is old enough for, and never an untagged one', () => {
		expect(ids(plan({ birth: bornWeeksAgo(10), exercises: library })).exercises).toEqual([
			'cat',
			'name-game'
		]);
	});

	it('holds nothing back by age when the birth date isn’t known', () => {
		const p = plan({ exercises: library });
		expect(p.ageWeeks).toBeUndefined();
		expect(ids(p).exercises).toEqual(['name-game', 'stop-go', 'cat']);
	});

	it('leaves out what the dog has started, and offers what builds on it', () => {
		const p = plan({
			birth: bornWeeksAgo(20),
			exercises: library,
			started: new Set(['name-game'])
		});
		expect(ids(p).exercises).toEqual(['recall', 'stop-go', 'cat']);
	});

	it('lists the best-started-young first only while the dog is under 16 weeks', () => {
		expect(ids(plan({ birth: bornWeeksAgo(15), exercises: library })).exercises[0]).toBe('cat');
		expect(ids(plan({ birth: bornWeeksAgo(16), exercises: library })).exercises).toEqual([
			'name-game',
			'stop-go',
			'cat'
		]);
	});

	it('moves a dismissed exercise to dismissed, until the dog starts it', () => {
		const dismissed = new Set(['exercise:cat']);
		const p = plan({ exercises: library, dismissed });
		expect(ids(p).exercises).not.toContain('cat');
		expect(p.dismissed).toEqual([{ kind: 'exercise', exercise: library[3] }]);
		expect(plan({ exercises: library, dismissed, started: new Set(['cat']) }).dismissed).toEqual(
			[]
		);
	});

	it('marks an unreviewed place in the plan as a draft', () => {
		const p = plan({ exercises: [exercise('draft', { review: undefined })] });
		expect(p.exercises).toEqual([
			{ exercise: expect.objectContaining({ id: 'draft' }), draft: true }
		]);
	});
});

describe('starterPlan: care prompts', () => {
	const prompts = [
		checkpoint('first-check', { untilWeeks: 26 }),
		checkpoint('class', { category: 'puppy_school', fromWeeks: 7, untilWeeks: 20 }),
		checkpoint('parasites', { category: 'parasite_prevention' }),
		checkpoint('yearly', { fromWeeks: 52 }),
		checkpoint('microchip', { category: 'other', title: 'Microchip check' })
	];

	it('shows each prompt only between its ages', () => {
		expect(ids(plan({ birth: bornWeeksAgo(10), checkpoints: prompts })).checkpoints).toEqual([
			'first-check',
			'class',
			'parasites',
			'microchip'
		]);
		expect(ids(plan({ birth: bornWeeksAgo(60), checkpoints: prompts })).checkpoints).toEqual([
			'parasites',
			'yearly',
			'microchip'
		]);
	});

	it('without a birth date, shows only the prompts for any age', () => {
		expect(ids(plan({ checkpoints: prompts })).checkpoints).toEqual(['parasites', 'microchip']);
	});

	it('drops a prompt the dog’s care covers since it reached that age, and an `other` one only by title', () => {
		const p = plan({
			birth: bornWeeksAgo(60),
			checkpoints: prompts,
			care: [
				// A vet visit as a puppy doesn't stand in for the yearly check
				{ category: 'vet_appointment', title: 'Vet', dueDate: '2026-01-10' as PlainDate },
				{ category: 'parasite_prevention', title: 'Tick pill', dueDate: '2026-12-20' as PlainDate },
				{ category: 'other', title: 'Groomer', dueDate: '2026-12-20' as PlainDate }
			]
		});
		expect(ids(p).checkpoints).toEqual(['yearly', 'microchip']);
		const later = plan({
			birth: bornWeeksAgo(60),
			checkpoints: prompts,
			care: [
				{ category: 'vet_appointment', title: 'Check-up', dueDate: '2026-12-10' as PlainDate },
				{ category: 'other', title: ' microchip CHECK', dueDate: '2026-12-20' as PlainDate }
			]
		});
		expect(ids(later).checkpoints).toEqual(['parasites']);
	});

	it('moves a dismissed prompt to dismissed', () => {
		const p = plan({ checkpoints: prompts, dismissed: new Set(['checkpoint:parasites']) });
		expect(ids(p).checkpoints).toEqual(['microchip']);
		expect(p.dismissed).toEqual([{ kind: 'checkpoint', checkpoint: prompts[2] }]);
	});
});

describe('isSuggestionKey', () => {
	it('takes an exercise or checkpoint slug, nothing else', () => {
		expect(isSuggestionKey('exercise:name-game')).toBe(true);
		expect(isSuggestionKey('checkpoint:yearly-check')).toBe(true);
		expect(isSuggestionKey('goal:name-game')).toBe(false);
		expect(isSuggestionKey('exercise:Name Game')).toBe(false);
		expect(isSuggestionKey('exercise:')).toBe(false);
	});
});

describe('checkpointProblems', () => {
	it('finds a repeated id and an age range that ends before it starts', () => {
		expect(
			checkpointProblems([
				checkpoint('a'),
				checkpoint('a'),
				checkpoint('b', { fromWeeks: 20, untilWeeks: 20 })
			])
		).toEqual(['a: the id is used twice', 'b: untilWeeks must be after fromWeeks']);
	});
});
