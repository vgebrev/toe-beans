import { describe, expect, it } from 'vitest';
import type { BehaviourEvent } from './behaviour-event.js';
import type { PlainDate } from './calendar.js';
import type { PlannedSession, SessionStatus } from './planner.js';
import { lastSevenDays, progressFrom } from './progress.js';
import type { Outcome, SessionLog } from './session-log.js';

const timeZone = 'Africa/Johannesburg';
const today = '2026-12-01' as PlainDate;
const now = new Date('2026-12-01T10:00:00Z'); // 12:00 in Johannesburg

const log = (practisedAt: string, outcome: Outcome = 'not_assessed') =>
	({ practisedAt: new Date(practisedAt), outcome }) as SessionLog;
const session = (scheduledAt: string, status: SessionStatus) =>
	({ scheduledAt: new Date(scheduledAt), status }) as PlannedSession;
const event = (category: BehaviourEvent['category']) => ({ category }) as BehaviourEvent;

const count = (input: Partial<Parameters<typeof lastSevenDays>[0]>) =>
	lastSevenDays({ today, now, timeZone, logs: [], sessions: [], events: [], ...input });

describe('lastSevenDays', () => {
	it('runs from six days back to today', () => {
		expect(progressFrom(today)).toBe('2026-11-25');
		expect(count({})).toMatchObject({ from: '2026-11-25', to: '2026-12-01' });
	});

	it('counts practice days on the household calendar, apart from the sessions', () => {
		const summary = count({
			logs: [
				log('2026-11-30T22:30:00Z'), // 1 Dec, 00:30 in Johannesburg
				log('2026-12-01T06:00:00Z'),
				log('2026-11-29T08:00:00Z')
			]
		});
		expect(summary.sessions).toBe(3);
		expect(summary.practisedDays).toBe(2);
	});

	it('keeps Not assessed as its own count, never a success', () => {
		const summary = count({
			logs: [
				log('2026-11-30T08:00:00Z', 'successful'),
				log('2026-11-30T09:00:00Z', 'not_assessed'),
				log('2026-11-30T10:00:00Z', 'not_assessed'),
				log('2026-11-30T11:00:00Z', 'not_yet')
			]
		});
		expect(summary.outcomes).toEqual({
			successful: 1,
			partial: 0,
			not_yet: 1,
			not_assessed: 2
		});
	});

	it('counts the plan: done, skipped, and missed once its time has passed', () => {
		const summary = count({
			sessions: [
				session('2026-11-30T05:00:00Z', 'completed'),
				session('2026-11-30T06:00:00Z', 'skipped'),
				session('2026-11-30T07:00:00Z', 'planned'),
				session('2026-11-30T08:00:00Z', 'cancelled'),
				session('2026-12-01T15:00:00Z', 'planned'), // later today: not yet missed
				session('2026-12-01T16:00:00Z', 'completed') // later today, done early
			]
		});
		expect(summary.planned).toEqual({ completed: 2, skipped: 1, missed: 1 });
	});

	it('counts events by kind, only those that happened', () => {
		const summary = count({
			events: [event('toileting_accident'), event('barking'), event('toileting_accident')]
		});
		expect(summary.events).toEqual({ toileting_accident: 2, barking: 1 });
	});
});
