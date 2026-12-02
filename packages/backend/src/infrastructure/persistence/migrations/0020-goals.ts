// Training goals (architecture D52, backlog P1-A). One goal per dog and exercise, kept by a unique
// index; a dog's are read by the index's prefix, and whether an exercise has any by its own index.
// A goal shows the dog's latest logs of its exercise, read by dog and exercise, newest first.
import { GOALS } from '../goal-collection.js';
import { SESSION_LOGS } from '../session-log-collection.js';
import type { Migration } from './runner.js';

export const goalIndexes: Migration = {
	id: '0020-goals',
	async up(db) {
		await db
			.collection(GOALS)
			.createIndex({ householdId: 1, dogId: 1, exerciseId: 1 }, { unique: true });
		await db.collection(GOALS).createIndex({ householdId: 1, exerciseId: 1 });
		await db
			.collection(SESSION_LOGS)
			.createIndex({ householdId: 1, dogId: 1, exerciseId: 1, practisedAt: -1 });
	}
};
