// A dog's last 7 days, for its profile (architecture D53, FR-14): /api/v1/dogs/:id/last-7-days.
// Counts side by side, never a rate, total or score; Not assessed is its own count.
import { z } from 'zod';
import { EventCategory } from './behaviour-events.js';
import { Outcome } from './session-logs.js';

const count = z.number().int().nonnegative();

export const LastSevenDays = z.object({
	/** The first day and today, on the household's calendar. */
	from: z.iso.date(),
	to: z.iso.date(),
	/** Days with a log on them, and every log, planned or not. */
	practisedDays: count,
	sessions: count,
	/** Sessions due in these days: done, skipped, and still planned once their time has passed. */
	planned: z.object({ completed: count, skipped: count, missed: count }),
	outcomes: z.record(Outcome, count),
	/** Only the kinds that happened. */
	events: z.partialRecord(EventCategory, count)
});
export type LastSevenDays = z.infer<typeof LastSevenDays>;
