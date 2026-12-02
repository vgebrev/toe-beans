import { describe, expect, it } from 'vitest';
import type { EventCategory } from '../../domain/behaviour-event.js';
import { createIdGenerator, type Id } from '../../domain/id.js';
import type { SessionStatus } from '../../domain/planner.js';
import type { Outcome } from '../../domain/session-log.js';
import { memoryBehaviourEvents } from '../../testing/behaviour-events.js';
import { manualClock } from '../../testing/clock.js';
import { memoryDogs } from '../../testing/dogs.js';
import { memoryPlannedSessions } from '../../testing/planner.js';
import { memorySessionLogs } from '../../testing/session-logs.js';
import type { PlannerContext } from '../auth/auth.js';
import { createProgress } from './progress.js';

// 1 Dec 2026, 12:00 in Johannesburg: the window is 25 Nov 00:00 to 2 Dec 00:00 there.
const at = new Date('2026-12-01T10:00:00Z');
const ctx = (householdId = 'h1'): PlannerContext => ({
	userId: 'sam' as Id,
	householdId: householdId as Id,
	role: 'caregiver',
	timeZone: 'Africa/Johannesburg'
});

async function setup() {
	const clock = manualClock(at);
	const now = () => clock.now();
	const ids = createIdGenerator(() => now().getTime());
	const dogs = memoryDogs(now);
	const dog = (name: string, householdId = 'h1') =>
		dogs.insert({
			id: ids.next(),
			householdId: householdId as Id,
			name,
			photo: { photoId: ids.next(), updatedAt: at },
			accent: 0
		});
	const rosie = await dog('Rosie');
	const miso = await dog('Miso');
	const sessionLogs = memorySessionLogs(now);
	const behaviourEvents = memoryBehaviourEvents(now);
	const plannedSessions = memoryPlannedSessions(now);
	const logOf = (practisedAt: string, outcome: Outcome = 'not_assessed', dogId = rosie.id) =>
		sessionLogs.insert({
			id: ids.next(),
			householdId: 'h1' as Id,
			dogId,
			exerciseId: 'recall-basics',
			exerciseContentVersion: 1,
			caregiverId: 'sam' as Id,
			updatedBy: 'sam' as Id,
			practisedAt: new Date(practisedAt),
			outcome
		});
	const eventOf = (occurredAt: string, category: EventCategory, dogId = rosie.id) =>
		behaviourEvents.insert({
			id: ids.next(),
			householdId: 'h1' as Id,
			dogId,
			occurredAt: new Date(occurredAt),
			category,
			recordedBy: 'sam' as Id,
			updatedBy: 'sam' as Id
		});
	const sessionOf = (scheduledAt: string, status: SessionStatus, dogId = rosie.id) =>
		plannedSessions.insert({
			id: ids.next(),
			householdId: 'h1' as Id,
			dogId,
			exerciseId: 'recall-basics',
			scheduledAt: new Date(scheduledAt),
			status,
			updatedBy: 'sam' as Id
		});
	const progress = createProgress({ dogs, sessionLogs, plannedSessions, behaviourEvents, clock });
	return { progress, rosie, miso, dog, sessionLogs, logOf, eventOf, sessionOf };
}

describe('progress.lastSevenDays', () => {
	it("counts only the dog's records in the window, on the household's calendar", async () => {
		const { progress, rosie, miso, logOf, eventOf, sessionOf } = await setup();
		await logOf('2026-11-24T21:59:00Z', 'successful'); // 24 Nov, 23:59: before the window
		await logOf('2026-11-24T22:00:00Z', 'successful'); // 25 Nov, 00:00
		await logOf('2026-12-01T08:00:00Z', 'not_yet');
		await logOf('2026-12-01T08:30:00Z', 'not_assessed');
		await logOf('2026-12-01T08:00:00Z', 'successful', miso.id);
		await eventOf('2026-11-30T08:00:00Z', 'barking');
		await eventOf('2026-11-30T08:00:00Z', 'fear', miso.id);
		await sessionOf('2026-11-30T05:00:00Z', 'completed');
		await sessionOf('2026-11-30T06:00:00Z', 'planned');
		await sessionOf('2026-11-30T06:00:00Z', 'planned', miso.id);
		await sessionOf('2026-11-20T06:00:00Z', 'planned');

		const result = await progress.lastSevenDays(ctx(), rosie.id);

		expect(result).toEqual({
			ok: true,
			value: {
				from: '2026-11-25',
				to: '2026-12-01',
				practisedDays: 2,
				sessions: 3,
				planned: { completed: 1, skipped: 0, missed: 1 },
				outcomes: { successful: 1, partial: 0, not_yet: 1, not_assessed: 1 },
				events: { barking: 1 }
			}
		});
	});

	it('leaves deleted logs out', async () => {
		const { progress, rosie, sessionLogs, logOf } = await setup();
		const gone = await logOf('2026-12-01T08:00:00Z', 'successful');
		await sessionLogs.softDelete('h1' as Id, gone.id, gone.version, 'sam' as Id);
		const result = await progress.lastSevenDays(ctx(), rosie.id);
		expect(result.ok && result.value.sessions).toBe(0);
	});

	it('reads past a page of logs', async () => {
		const { progress, rosie, logOf } = await setup();
		for (let i = 0; i < 501; i++)
			await logOf(new Date(Date.parse('2026-11-28T08:00:00Z') + i * 60_000).toISOString());
		const result = await progress.lastSevenDays(ctx(), rosie.id);
		expect(result.ok && result.value.sessions).toBe(501);
	});

	it("is a 404 for another household's dog or a made-up ID", async () => {
		const { progress, dog } = await setup();
		const theirs = await dog('Theirs', 'h9');
		for (const id of [theirs.id, 'nonsense']) {
			const result = await progress.lastSevenDays(ctx(), id);
			expect(result).toMatchObject({ ok: false, error: { kind: 'not-found', resource: 'dog' } });
		}
	});
});
