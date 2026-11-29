// The exercises a household can train (architecture §3.8, D49): the library and its own. Adding
// one is for members, like everything household-owned.
import { backend } from '#lib/server/backend.js';
import { jsonBody, toResponse, unauthenticated } from '#lib/server/respond.js';

export async function GET({ locals }) {
	if (!locals.viewer) return unauthenticated();
	return toResponse(await backend().http.exercises.list(locals.viewer));
}

export async function POST({ locals, request }) {
	if (!locals.viewer) return unauthenticated();
	return toResponse(
		await backend().http.exercises.create(locals.viewer, { body: await jsonBody(request) })
	);
}
