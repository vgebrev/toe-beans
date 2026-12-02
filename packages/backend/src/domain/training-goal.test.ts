import { describe, expect, it } from 'vitest';
import type { Id } from './id.js';
import {
	GOAL_HISTORY_MAX,
	changeGoal,
	cleanGoalStart,
	startEntry,
	type TrainingGoal
} from './training-goal.js';

const at = new Date('2026-11-30T08:00:00Z');
const later = new Date('2026-12-03T08:00:00Z');
const sam = 'sam' as Id;
const alex = 'alex' as Id;

function goal(overrides: Partial<TrainingGoal> = {}): TrainingGoal {
	const start = { stage: 'developing' as const, context: 'in the kitchen' };
	return {
		id: 'g' as Id,
		householdId: 'h' as Id,
		dogId: 'd' as Id,
		exerciseId: 'recall-basics',
		...start,
		history: [startEntry(start, sam, at)],
		createdBy: sam,
		updatedBy: sam,
		version: 1,
		createdAt: at,
		updatedAt: at,
		...overrides
	};
}

describe('cleanGoalStart', () => {
	it('starts at Introduced, with no context, unless told otherwise', () => {
		expect(cleanGoalStart({})).toEqual({ ok: true, value: { stage: 'introduced' } });
		expect(cleanGoalStart({ stage: 'reliable', context: '  in the   kitchen ' })).toEqual({
			ok: true,
			value: { stage: 'reliable', context: 'in the kitchen' }
		});
		expect(cleanGoalStart({ context: '  ' })).toEqual({ ok: true, value: { stage: 'introduced' } });
	});

	it('refuses a stage it doesn’t know and a context past one line of 120', () => {
		const result = cleanGoalStart({ stage: 'mastered', context: 'x'.repeat(121) });
		expect(result).toMatchObject({
			ok: false,
			error: {
				kind: 'validation',
				fields: { stage: [expect.any(String)], context: [expect.any(String)] }
			}
		});
	});
});

describe('changeGoal', () => {
	it('appends a change with the stage and context then, and keeps what came before', () => {
		const result = changeGoal(goal(), { stage: 'reliable' }, alex, later);
		expect(result).toEqual({
			ok: true,
			value: {
				stage: 'reliable',
				context: 'in the kitchen',
				ended: undefined,
				updatedBy: alex,
				history: [
					{ at, by: sam, event: 'started', stage: 'developing', context: 'in the kitchen' },
					{ at: later, by: alex, event: 'changed', stage: 'reliable', context: 'in the kitchen' }
				]
			}
		});
	});

	it('moves on to a new context at a lower stage in one change', () => {
		const reliable = goal({ stage: 'reliable' });
		const result = changeGoal(
			reliable,
			{ stage: 'developing', context: 'in the garden' },
			sam,
			later
		);
		expect(result.ok && result.value?.history.at(-1)).toEqual({
			at: later,
			by: sam,
			event: 'changed',
			stage: 'developing',
			context: 'in the garden'
		});
	});

	it('clears the context with null', () => {
		const result = changeGoal(goal(), { context: null }, sam, later);
		expect(result.ok && result.value).toMatchObject({ context: undefined });
		expect(result.ok && result.value?.history.at(-1)).not.toHaveProperty('context');
	});

	it('changes nothing when nothing differs', () => {
		expect(
			changeGoal(goal(), { stage: 'developing', context: 'in the kitchen' }, sam, later)
		).toEqual({
			ok: true,
			value: null
		});
		expect(changeGoal(goal(), { ended: null }, sam, later)).toEqual({ ok: true, value: null });
	});

	it('achieves only a reliable goal, and sets one aside at any stage', () => {
		expect(changeGoal(goal(), { ended: 'achieved' }, sam, later)).toMatchObject({
			ok: false,
			error: { fields: { ended: [expect.any(String)] } }
		});
		const achieved = changeGoal(goal({ stage: 'reliable' }), { ended: 'achieved' }, sam, later);
		expect(achieved.ok && achieved.value).toMatchObject({
			ended: { as: 'achieved', at: later, by: sam },
			history: [{}, { event: 'achieved', stage: 'reliable' }]
		});
		const aside = changeGoal(goal(), { ended: 'set_aside' }, alex, later);
		expect(aside.ok && aside.value).toMatchObject({ ended: { as: 'set_aside', by: alex } });
	});

	it('reopens an ended goal where it was, and changes it only once reopened', () => {
		const ended = goal({ ended: { as: 'set_aside', at, by: sam } });
		expect(changeGoal(ended, { stage: 'reliable' }, sam, later)).toMatchObject({
			ok: false,
			error: { kind: 'validation' }
		});
		expect(changeGoal(ended, { ended: 'achieved' }, sam, later)).toMatchObject({ ok: false });
		const reopened = changeGoal(ended, { ended: null }, alex, later);
		expect(reopened.ok && reopened.value).toMatchObject({
			ended: undefined,
			stage: 'developing',
			context: 'in the kitchen',
			history: [{}, { event: 'reopened', by: alex }]
		});
	});

	it('ends or reopens a goal only on its own', () => {
		expect(changeGoal(goal(), { ended: 'set_aside', stage: 'reliable' }, sam, later)).toMatchObject(
			{
				ok: false
			}
		);
	});

	it('stops at the history limit', () => {
		const full = goal({
			history: Array.from({ length: GOAL_HISTORY_MAX }, () =>
				startEntry({ stage: 'introduced' }, sam, at)
			)
		});
		expect(changeGoal(full, { stage: 'reliable' }, sam, later)).toMatchObject({ ok: false });
	});
});
