// A household's own exercises (architecture D49, backlog P1-J). They're read by household. Whether
// one has been used, which decides between deleting and archiving it, and archiving's cancelling of
// its planned sessions read sessions and logs by exercise; series are few, so they go without.
import { HOUSEHOLD_EXERCISES } from '../household-exercise-collection.js';
import { PLANNED_SESSIONS } from '../planner-collections.js';
import { SESSION_LOGS } from '../session-log-collection.js';
import type { Migration } from './runner.js';

export const householdExerciseIndexes: Migration = {
	id: '0018-household-exercises',
	async up(db) {
		await db.collection(HOUSEHOLD_EXERCISES).createIndex({ householdId: 1, _id: 1 });
		await db.collection(PLANNED_SESSIONS).createIndex({ householdId: 1, exerciseId: 1, status: 1 });
		await db.collection(SESSION_LOGS).createIndex({ householdId: 1, exerciseId: 1 });
	}
};
