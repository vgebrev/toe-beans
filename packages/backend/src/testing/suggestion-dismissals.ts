// An in-memory double for the starter plan's dismissals, for unit tests of the use cases. The
// Mongo adapter has its own integration test.
import type { SuggestionDismissalRepository } from '../application/ports/index.js';
import type { SuggestionKey } from '../domain/starter-plan.js';

export function memorySuggestionDismissals(): SuggestionDismissalRepository & {
	all(): { householdId: string; dogId: string; key: SuggestionKey }[];
} {
	const rows: { householdId: string; dogId: string; key: SuggestionKey }[] = [];
	const at = (householdId: string, dogId: string, key: string) =>
		rows.findIndex((r) => r.householdId === householdId && r.dogId === dogId && r.key === key);
	return {
		all: () => structuredClone(rows),
		listForDog: async (householdId, dogId) =>
			rows.filter((r) => r.householdId === householdId && r.dogId === dogId).map((r) => r.key),
		async add(householdId, dogId, key) {
			if (at(householdId, dogId, key) < 0) rows.push({ householdId, dogId, key });
		},
		async remove(householdId, dogId, key) {
			const i = at(householdId, dogId, key);
			if (i >= 0) rows.splice(i, 1);
		}
	};
}
