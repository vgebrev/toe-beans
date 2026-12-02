// A dog's last 7 days for its profile (architecture D53, FR-14): read when asked, never stored, so
// a corrected or deleted log is counted as it now is. Only the household's own dog is counted; any
// other is the same 404 as a missing one (§4.4).
import { addDays, startOfDay, todayIn } from '../../domain/calendar.js';
import { isId, type Id } from '../../domain/id.js';
import { lastSevenDays, progressFrom, type LastSevenDays } from '../../domain/progress.js';
import { err, ok, type Result } from '../../domain/result.js';
import type { PlannerContext } from '../auth/auth.js';
import { notFound, type NotFoundError } from '../errors.js';
import type { Ports, TimelineCursor, TimelineQuery } from '../ports/index.js';

/** History's pages, read oldest first until one comes back short. */
const PAGE = 500;

async function everything<T extends { id: Id }>(
	page: (query: TimelineQuery) => Promise<T[]>,
	at: (item: T) => Date,
	query: Omit<TimelineQuery, 'limit' | 'order' | 'after'>
): Promise<T[]> {
	const all: T[] = [];
	let after: TimelineCursor | undefined;
	for (;;) {
		const found = await page({ ...query, order: 'oldest', limit: PAGE, ...(after && { after }) });
		all.push(...found);
		const last = found.at(-1);
		if (found.length < PAGE || !last) return all;
		after = { at: at(last), id: last.id };
	}
}

type Deps = Pick<Ports, 'dogs' | 'sessionLogs' | 'plannedSessions' | 'behaviourEvents' | 'clock'>;

export type Progress = ReturnType<typeof createProgress>;

export function createProgress({
	dogs,
	sessionLogs,
	plannedSessions,
	behaviourEvents,
	clock
}: Deps) {
	return {
		async lastSevenDays(
			ctx: PlannerContext,
			dogId: string
		): Promise<Result<LastSevenDays, NotFoundError>> {
			const dog = isId(dogId) ? await dogs.findById(ctx.householdId, dogId) : null;
			if (!dog) return err(notFound('dog'));
			const now = clock.now();
			const today = todayIn(now, ctx.timeZone);
			const window = {
				dogId: dog.id,
				from: startOfDay(progressFrom(today), ctx.timeZone),
				to: startOfDay(addDays(today, 1), ctx.timeZone)
			};
			const [logs, events, sessions] = await Promise.all([
				everything(
					(q) => sessionLogs.listTimeline(ctx.householdId, q),
					(l) => l.practisedAt,
					window
				),
				everything(
					(q) => behaviourEvents.listTimeline(ctx.householdId, q),
					(e) => e.occurredAt,
					window
				),
				plannedSessions.listBetween(ctx.householdId, window.from, window.to)
			]);
			return ok(
				lastSevenDays({
					today,
					now,
					timeZone: ctx.timeZone,
					logs,
					events,
					sessions: sessions.filter((s) => s.dogId === dog.id)
				})
			);
		}
	};
}
