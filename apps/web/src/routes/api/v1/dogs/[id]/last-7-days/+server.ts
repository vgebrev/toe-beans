// A dog's last 7 days, for its profile (architecture D53, FR-14).
import { backend } from '#lib/server/backend.js';
import { toResponse, unauthenticated } from '#lib/server/respond.js';

export async function GET({ locals, params }) {
	if (!locals.viewer) return unauthenticated();
	return toResponse(
		await backend().http.progress.lastSevenDays(locals.viewer, { dogId: params.id })
	);
}
