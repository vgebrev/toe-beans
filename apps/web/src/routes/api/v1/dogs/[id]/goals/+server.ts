// A dog's training goals, the latest changed first, and setting one (architecture D52).
import { backend } from '#lib/server/backend.js';
import { jsonBody, toResponse, unauthenticated } from '#lib/server/respond.js';

export async function GET({ locals, params }) {
	if (!locals.viewer) return unauthenticated();
	return toResponse(await backend().http.goals.listForDog(locals.viewer, { dogId: params.id }));
}

export async function POST({ locals, params, request }) {
	if (!locals.viewer) return unauthenticated();
	return toResponse(
		await backend().http.goals.create(locals.viewer, {
			dogId: params.id,
			body: await jsonBody(request)
		})
	);
}
