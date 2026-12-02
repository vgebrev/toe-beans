// Care records and contacts (architecture D51, backlog P1-D). Contacts are read by household; a
// dog's weights and health notes by household and dog, newest day first, ending in `_id` so the
// whole sort comes from the index.
import { CONTACTS, HEALTH_NOTES, WEIGHTS } from '../care-record-collections.js';
import type { Migration } from './runner.js';

export const careRecordIndexes: Migration = {
	id: '0019-care-records',
	async up(db) {
		await db.collection(CONTACTS).createIndex({ householdId: 1, _id: 1 });
		for (const name of [WEIGHTS, HEALTH_NOTES]) {
			await db.collection(name).createIndex({ householdId: 1, dogId: 1, date: -1, _id: -1 });
		}
	}
};
