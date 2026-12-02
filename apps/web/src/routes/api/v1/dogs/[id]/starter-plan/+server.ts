// A dog's starter plan: suggested exercises and care prompts (architecture D54, FR-13).
import { backend } from '#lib/server/backend.js';
import { toResponse, unauthenticated } from '#lib/server/respond.js';

export async function GET({ locals, params }) {
	if (!locals.viewer) return unauthenticated();
	return toResponse(await backend().http.starterPlan.get(locals.viewer, { dogId: params.id }));
}
