// Lists in either order (backlog P1-I, ui.md §5.1). History's timeline and the Care tab's *Done
// and cancelled* are read a page at a time, newest or oldest first, by a time or date and then by
// ID. Each index here ends in `_id`, so the index gives the whole order and a page reads only its
// own documents, read forwards for one order and backwards for the other. Each replaces an index
// that is a prefix of it, which the new one also serves.
import type { Db, IndexSpecification } from 'mongodb';
import { BEHAVIOUR_EVENTS } from '../behaviour-event-collection.js';
import { CARE_TASKS } from '../care-task-collection.js';
import { SESSION_LOGS } from '../session-log-collection.js';
import type { Migration } from './runner.js';

const INDEX_NOT_FOUND = 27;

async function replace(db: Db, collection: string, old: string, key: IndexSpecification) {
	await db.collection(collection).createIndex(key);
	try {
		await db.collection(collection).dropIndex(old);
	} catch (error) {
		if ((error as { code?: number }).code !== INDEX_NOT_FOUND) throw error;
	}
}

export const listOrderIndexes: Migration = {
	id: '0017-list-order',
	async up(db) {
		await replace(db, SESSION_LOGS, 'householdId_1_practisedAt_-1', {
			householdId: 1,
			practisedAt: -1,
			_id: -1
		});
		await replace(db, SESSION_LOGS, 'householdId_1_dogId_1_practisedAt_-1', {
			householdId: 1,
			dogId: 1,
			practisedAt: -1,
			_id: -1
		});
		await replace(db, BEHAVIOUR_EVENTS, 'householdId_1_occurredAt_-1', {
			householdId: 1,
			occurredAt: -1,
			_id: -1
		});
		await replace(db, BEHAVIOUR_EVENTS, 'householdId_1_dogId_1_occurredAt_-1', {
			householdId: 1,
			dogId: 1,
			occurredAt: -1,
			_id: -1
		});
		await replace(db, CARE_TASKS, 'householdId_1_status_1_dueDate_1', {
			householdId: 1,
			status: 1,
			dueDate: 1,
			_id: 1
		});
	}
};
