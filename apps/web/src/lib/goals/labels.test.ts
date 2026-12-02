import type { Goal } from '@toe-beans/contracts';
import { describe, expect, it } from 'vitest';
import { goalSummary, historyText, stageSince } from './labels.js';

const tz = 'Africa/Johannesburg';
const entry = (
	event: Goal['history'][number]['event'],
	stage: Goal['stage'],
	at: string,
	context?: string
) => ({ at, by: 'Sam', event, stage, ...(context && { context }) });

const goal = (overrides: Partial<Goal> = {}): Goal => ({
	id: 'g',
	dog: { id: 'd', name: 'Rosie', archived: false },
	exercise: { id: 'recall-basics', title: 'Recall basics', own: false, archived: false },
	stage: 'developing',
	context: 'in the garden',
	history: [
		entry('changed', 'developing', '2026-11-20T08:00:00Z', 'in the garden'),
		entry('changed', 'reliable', '2026-11-12T08:00:00Z', 'in the kitchen'),
		entry('started', 'introduced', '2026-11-01T08:00:00Z', 'in the kitchen')
	],
	recent: [],
	updatedAt: '2026-11-20T08:00:00Z',
	etag: '"3"',
	...overrides
});

describe('historyText', () => {
	it('says what each change did, a move to a new place at a lower stage as moving on', () => {
		const [moved, reliable, started] = goal().history;
		expect(historyText(started!, undefined)).toBe('Set at Introduced · in the kitchen');
		expect(historyText(reliable!, started)).toBe('Reliable · in the kitchen');
		expect(historyText(moved!, reliable)).toBe('Moved on: Developing · in the garden');
		expect(historyText(entry('set_aside', 'developing', '2026-11-21T08:00:00Z'), moved)).toBe(
			'Set aside'
		);
		expect(historyText(entry('reopened', 'developing', '2026-11-22T08:00:00Z'), moved)).toBe(
			'Back to work on'
		);
	});
});

describe('stageSince and goalSummary', () => {
	it('dates the stage from when it was reached, not from a later ending or reopening', () => {
		const reopened = goal({
			history: [
				entry('reopened', 'developing', '2026-11-25T08:00:00Z', 'in the garden'),
				entry('set_aside', 'developing', '2026-11-24T08:00:00Z', 'in the garden'),
				...goal().history
			]
		});
		expect(stageSince(reopened)).toBe('2026-11-20T08:00:00Z');
	});

	it('says the stage, since when, and when it was last practised', () => {
		const now = new Date('2026-11-30T10:00:00Z');
		expect(goalSummary(goal(), tz, now)).toMatch(/^Developing since \D*20\D* · not practised yet$/);
		const practised = goal({
			recent: [{ id: 'l', practisedAt: '2026-11-29T16:00:00Z', outcome: 'not_assessed', by: 'Sam' }]
		});
		expect(goalSummary(practised, tz, now)).toMatch(/· practised yesterday$/);
	});
});
