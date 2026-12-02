// A dog's dated health notes, newest day first, and adding one (architecture D51).
import { backend } from '#lib/server/backend.js';
import { jsonBody, toResponse, unauthenticated } from '#lib/server/respond.js';

export async function GET({ locals, params }) {
	if (!locals.viewer) return unauthenticated();
	return toResponse(await backend().http.healthNotes.list(locals.viewer, { dogId: params.id }));
}

export async function POST({ locals, params, request }) {
	if (!locals.viewer) return unauthenticated();
	return toResponse(
		await backend().http.healthNotes.create(locals.viewer, {
			dogId: params.id,
			body: await jsonBody(request)
		})
	);
}
