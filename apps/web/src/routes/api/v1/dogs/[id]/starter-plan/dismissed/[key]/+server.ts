// Setting a starter plan suggestion aside for a dog (PUT), or suggesting it again (DELETE), D54.
import { backend } from '#lib/server/backend.js';
import { toResponse, unauthenticated } from '#lib/server/respond.js';

export async function PUT({ locals, params }) {
	if (!locals.viewer) return unauthenticated();
	return toResponse(
		await backend().http.starterPlan.dismiss(locals.viewer, { dogId: params.id, key: params.key })
	);
}

export async function DELETE({ locals, params }) {
	if (!locals.viewer) return unauthenticated();
	return toResponse(
		await backend().http.starterPlan.restore(locals.viewer, { dogId: params.id, key: params.key })
	);
}
