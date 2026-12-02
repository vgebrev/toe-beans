// The Care tab's *Done and cancelled*, a page at a time, newest or oldest first (architecture §5.2,
// D30, FR-10, backlog P1-I).
import { backend } from '#lib/server/backend.js';
import { toResponse, unauthenticated } from '#lib/server/respond.js';

export async function GET({ locals, url }) {
	if (!locals.viewer) return unauthenticated();
	return toResponse(
		await backend().http.careTasks.closed(locals.viewer, {
			query: Object.fromEntries(url.searchParams)
		})
	);
}
