import { describe, expect, it } from 'vitest';
import type { LastSevenDays } from '@toe-beans/contracts';
import { eventsLine, outcomeCounts, planLine, practiceLine } from './last-seven-days.js';

const none: LastSevenDays = {
	from: '2026-11-25',
	to: '2026-12-01',
	practisedDays: 0,
	sessions: 0,
	planned: { completed: 0, skipped: 0, missed: 0 },
	outcomes: { successful: 0, partial: 0, not_yet: 0, not_assessed: 0 },
	events: {}
};
const summary = (changes: Partial<LastSevenDays>): LastSevenDays => ({ ...none, ...changes });

describe('last 7 days lines', () => {
	it('has no lines with nothing in them', () => {
		expect(practiceLine(none)).toBeNull();
		expect(planLine(none)).toBeNull();
		expect(outcomeCounts(none)).toEqual([]);
		expect(eventsLine(none)).toBeNull();
	});

	it('says how often the dog practised', () => {
		expect(practiceLine(summary({ practisedDays: 5, sessions: 9 }))).toBe(
			'Practised on 5 of the last 7 days · 9 sessions'
		);
		expect(practiceLine(summary({ practisedDays: 1, sessions: 1 }))).toBe(
			'Practised on 1 of the last 7 days · 1 session'
		);
	});

	it('says how the plan went, without the noughts', () => {
		expect(planLine(summary({ planned: { completed: 4, skipped: 1, missed: 1 } }))).toBe(
			'Planned 6: 4 done · 1 skipped · 1 missed'
		);
		expect(planLine(summary({ planned: { completed: 0, skipped: 0, missed: 2 } }))).toBe(
			'Planned 2: 2 missed'
		);
	});

	it('keeps each outcome as its own count, Not assessed included', () => {
		const counts = outcomeCounts(
			summary({ outcomes: { successful: 3, partial: 0, not_yet: 1, not_assessed: 3 } })
		);
		expect(counts).toEqual([
			{ outcome: 'successful', count: 3 },
			{ outcome: 'not_yet', count: 1 },
			{ outcome: 'not_assessed', count: 3 }
		]);
	});

	it('lists events by kind, most first', () => {
		expect(eventsLine(summary({ events: { barking: 1, toileting_accident: 2, fear: 1 } }))).toBe(
			'Events: 2 accidents · 1 barking · 1 fearful moment'
		);
	});
});
