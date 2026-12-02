// The starter plan's dismissed suggestions (architecture D54, backlog P1-B): one per dog and key,
// read by the index's prefix.
import { SUGGESTION_DISMISSALS } from '../suggestion-dismissal-collection.js';
import type { Migration } from './runner.js';

export const suggestionDismissalIndexes: Migration = {
	id: '0021-suggestion-dismissals',
	async up(db) {
		await db
			.collection(SUGGESTION_DISMISSALS)
			.createIndex({ householdId: 1, dogId: 1, key: 1 }, { unique: true });
	}
};
