// Storage for care tasks (architecture §4.4, §5.2, D30). Every method but the tick's takes the
// household, so no call can reach another household's task by ID.
import type { PlainDate } from '../../domain/calendar.js';
import type {
	CareCategory,
	CareDetails,
	CareHistoryEntry,
	CareStatus,
	CareTask
} from '../../domain/care-task.js';
import type { Id } from '../../domain/id.js';
import type { Result } from '../../domain/result.js';
import type { NotFoundError, StaleVersionError } from '../errors.js';
import type { ListOrder } from './timeline.js';

export type NewCareTask = Omit<CareTask, 'version' | 'createdAt' | 'updatedAt'>;

/** A field set to undefined is removed. */
export type CareTaskChanges = { [K in keyof CareDetails]?: CareDetails[K] } & {
	dogId?: Id;
	status?: CareStatus;
	completedOn?: PlainDate | undefined;
	nextId?: Id | undefined;
	/** The whole history, with the new entries appended. */
	history?: CareHistoryEntry[];
	updatedBy: Id;
};

/**
 * One page of History's care source (D35): completed tasks by the day they were done and then by
 * ID, latest first unless `order` says oldest. Dates are on the household's clocks; History
 * places each on its day as an all-day entry, after the day's timed entries.
 */
export interface CareTimelineQuery {
	dogId?: Id;
	categories?: readonly CareCategory[];
	/** Done on or after. */
	from?: PlainDate;
	/** Done on or before. */
	to?: PlainDate;
	/** Latest first when left out. */
	order?: ListOrder;
	/**
	 * Where the page before ended: a task done on `date` with ID `id`, or, with no `id`, a timed
	 * entry on `date`, which is earlier in the day than that day's care tasks.
	 */
	after?: { date: PlainDate; id?: Id };
	limit: number;
}

/** Where a page of the Care tab's *Done and cancelled* ended. */
export interface ClosedCareCursor {
	dueDate: PlainDate;
	id: Id;
}

/** A page of completed and cancelled tasks of some dogs, by due date and then by ID. */
export interface ClosedCareQuery {
	dogIds: readonly Id[];
	/** Latest due first when left out. */
	order?: ListOrder;
	after?: ClosedCareCursor;
	limit: number;
}

export interface CareTaskRepository {
	insert(task: NewCareTask): Promise<CareTask>;
	findById(householdId: Id, id: Id): Promise<CareTask | null>;
	/** Applies `changes` if the task is still at `expectedVersion` (NFR-13). */
	update(
		householdId: Id,
		id: Id,
		expectedVersion: number,
		changes: CareTaskChanges
	): Promise<Result<CareTask, NotFoundError | StaleVersionError>>;
	/** Upcoming tasks, soonest first; with `until`, only those due by then (Today's *Coming up*). */
	listUpcoming(householdId: Id, options?: { until?: PlainDate }): Promise<CareTask[]>;
	/** A page of completed and cancelled tasks, latest due first unless asked for oldest. */
	listClosed(householdId: Id, query: ClosedCareQuery): Promise<CareTask[]>;
	/** How many completed and cancelled tasks those dogs have. */
	countClosed(householdId: Id, dogIds: readonly Id[]): Promise<number>;
	/**
	 * Completed and cancelled tasks last changed at or after `since`, which includes every one
	 * closed since then (Today's *Done* and *Skipped*), at most `limit`.
	 */
	listClosedSince(householdId: Id, since: Date, limit: number): Promise<CareTask[]>;
	/** History's care source: completed tasks by the day done, then by ID (D35). */
	listCompletedTimeline(householdId: Id, query: CareTimelineQuery): Promise<CareTask[]>;
	/**
	 * Every household's upcoming tasks due from `from` to `to`, both included. For the reminder
	 * tick only, which works across households (D27).
	 */
	listUpcomingAcrossHouseholds(from: PlainDate, to: PlainDate): Promise<CareTask[]>;
}
