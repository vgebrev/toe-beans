import { describe, expect, it } from 'vitest';
import { LastSevenDays } from '@toe-beans/contracts';
import { createProgress } from '../application/progress/progress.js';
import { createIdGenerator, type Id } from '../domain/id.js';
import { memoryBehaviourEvents } from '../testing/behaviour-events.js';
import { manualClock } from '../testing/clock.js';
import { memoryDogs } from '../testing/dogs.js';
import { memoryPlannedSessions } from '../testing/planner.js';
import { memorySessionLogs } from '../testing/session-logs.js';
import { memberViewer, noHousehold } from '../testing/viewers.js';
import { createProgressHttp } from './progress.js';

// Tuesday 1 December 2026, 12:00 in Johannesburg.
const at = new Date('2026-12-01T10:00:00Z');
const viewer = memberViewer('h1', 'Africa/Johannesburg');
const outsider = memberViewer('h2', 'Africa/Johannesburg');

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
		practisedAt: new Date('2026-11-30T08:00:00Z'),
		outcome: 'partial'
	});
	const http = createProgressHttp(
		createProgress({
			dogs,
			sessionLogs,
			plannedSessions: memoryPlannedSessions(now),
			behaviourEvents: memoryBehaviourEvents(now),
			clock
		})
	);
	return { http, dog };
}

describe('progress http', () => {
	it("answers a dog's last 7 days in the contract's shape", async () => {
		const { http, dog } = await setup();
		const response = await http.lastSevenDays(viewer, { dogId: dog.id });
		expect(response.status).toBe(200);
		expect(LastSevenDays.parse(response.body)).toEqual({
			from: '2026-11-25',
			to: '2026-12-01',
			practisedDays: 1,
			sessions: 1,
			planned: { completed: 0, skipped: 0, missed: 0 },
			outcomes: { successful: 0, partial: 1, not_yet: 0, not_assessed: 0 },
			events: {}
		});
	});

	it('is a 404 outside the household or without one', async () => {
		const { http, dog } = await setup();
		expect(await http.lastSevenDays(outsider, { dogId: dog.id })).toMatchObject({ status: 404 });
		expect(await http.lastSevenDays(noHousehold, { dogId: dog.id })).toMatchObject({
			status: 404
		});
	});
});
