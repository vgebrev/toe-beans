// Storage for the starter plan's dismissed suggestions (architecture §4.4, D54). Every method takes
// the household, so no call can reach another household's dog. A dismissal is a set membership,
// so adding it twice or removing it twice is the same as once: there's no version to check.
import type { Id } from '../../domain/id.js';
import type { SuggestionKey } from '../../domain/starter-plan.js';

export interface SuggestionDismissalRepository {
	/** The keys dismissed for the dog. */
	listForDog(householdId: Id, dogId: Id): Promise<SuggestionKey[]>;
	/** Dismisses the suggestion for the dog, unless it already is. */
	add(householdId: Id, dogId: Id, key: SuggestionKey, id: Id): Promise<void>;
	/** Brings the suggestion back for the dog; nothing if it wasn't dismissed. */
	remove(householdId: Id, dogId: Id, key: SuggestionKey): Promise<void>;
}
