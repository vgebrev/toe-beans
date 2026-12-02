// A dog's last 7 days (architecture D53, FR-14): how often it practised, how the plan went, how
// the logs said each practice went and what happened besides, as counts side by side. Practice and
// outcomes are kept apart, so practising often is never read as how well it went; outcomes are four
// counts with no rate, total or score, and *Not assessed* is never added to another. Emotional state
// and environment aren't counted, so nothing flattens them.
import type { BehaviourEvent, EventCategory } from './behaviour-event.js';
import { addDays, zonedDateTime, type PlainDate } from './calendar.js';
import type { PlannedSession } from './planner.js';
import { OUTCOMES, type Outcome, type SessionLog } from './session-log.js';

/** Today and the six days before. */
export const PROGRESS_DAYS = 7;

export interface LastSevenDays {
	/** The first day of the window and today, on the household's calendar. */
	from: PlainDate;
	to: PlainDate;
	/** The days the dog has a log on. */
	practisedDays: number;
	/** Every log, planned or not. */
	sessions: number;
	/** Sessions due in the window: done, skipped, and still planned once their time has passed. */
	planned: { completed: number; skipped: number; missed: number };
	outcomes: Record<Outcome, number>;
	/** Only the kinds that happened. */
	events: Partial<Record<EventCategory, number>>;
}

/** The first day of the window that ends today. */
export const progressFrom = (today: PlainDate): PlainDate => addDays(today, 1 - PROGRESS_DAYS);

/**
 * Counts one dog's records in the window. The caller gives only that dog's live logs and events and
 * its sessions due in the window; cancelled sessions, and those still ahead, aren't counted.
 */
export function lastSevenDays({
	today,
	now,
	timeZone,
	logs,
	sessions,
	events
}: {
	today: PlainDate;
	now: Date;
	timeZone: string;
	logs: readonly SessionLog[];
	sessions: readonly PlannedSession[];
	events: readonly BehaviourEvent[];
}): LastSevenDays {
	const outcomes = Object.fromEntries(OUTCOMES.map((o) => [o, 0])) as Record<Outcome, number>;
	const days = new Set<PlainDate>();
	for (const log of logs) {
		outcomes[log.outcome]++;
		days.add(zonedDateTime(log.practisedAt, timeZone).date);
	}
	const planned = { completed: 0, skipped: 0, missed: 0 };
	for (const session of sessions) {
		if (session.status === 'completed') planned.completed++;
		else if (session.status === 'skipped') planned.skipped++;
		else if (session.status === 'planned' && session.scheduledAt < now) planned.missed++;
	}
	const counted: Partial<Record<EventCategory, number>> = {};
	for (const event of events) counted[event.category] = (counted[event.category] ?? 0) + 1;
	return {
		from: progressFrom(today),
		to: today,
		practisedDays: days.size,
		sessions: logs.length,
		planned,
		outcomes,
		events: counted
	};
}
