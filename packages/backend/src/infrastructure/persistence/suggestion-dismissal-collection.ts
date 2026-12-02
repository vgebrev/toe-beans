// Mongo adapter for the starter plan's dismissed suggestions (architecture §3.5, §4.4, D54), on
// HouseholdCollection so every call is scoped to the household. One document per dog and key, kept
// by the unique index of migration 0021; adding is an upsert, so two people dismissing the same
// suggestion at once leave one.
import type { Db } from 'mongodb';
import type { Clock, SuggestionDismissalRepository } from '../../application/ports/index.js';
import type { Id } from '../../domain/id.js';
import type { SuggestionKey } from '../../domain/starter-plan.js';
import { HouseholdCollection, type HouseholdDocument } from './household-collection.js';
import { isDuplicateKey } from './mongo.js';

export const SUGGESTION_DISMISSALS = 'suggestionDismissals';

const SCHEMA = 1;

export interface DismissalDoc extends HouseholdDocument {
	dogId: Id;
	key: SuggestionKey;
}

export function mongoSuggestionDismissals(db: Db, clock: Clock): SuggestionDismissalRepository {
	const dismissals = new HouseholdCollection<DismissalDoc>(
		db.collection<DismissalDoc>(SUGGESTION_DISMISSALS),
		{ resource: 'suggestion', schemaVersion: SCHEMA, clock }
	);
	return {
		async listForDog(householdId, dogId) {
			const docs = await dismissals.find(householdId, { dogId }, { sort: { _id: 1 } });
			return docs.map((d) => d.key);
		},
		async add(householdId, dogId, key, id) {
			try {
				await dismissals.insertMissing(householdId, [
					{ match: { dogId, key }, id, fields: { dogId, key } }
				]);
			} catch (e) {
				// Someone else's upsert won the race: it's dismissed, which is all that was asked.
				if (!isDuplicateKey(e)) throw e;
			}
		},
		async remove(householdId, dogId, key) {
			await dismissals.deleteWhere(householdId, { dogId, key });
		}
	};
}
