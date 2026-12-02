// All of a dog's health notes (ui.md §4.5, D51). Another household's dog is the 404 page (§4.4).
import { Dog, HealthNotes } from '@toe-beans/contracts';
import { found } from '#lib/api-client/found.js';
import { createApiClient } from '#lib/api-client/index.js';

export async function load({ fetch, params }) {
	const api = createApiClient(fetch);
	const [dog, notes] = await Promise.all([
		api.get(`/dogs/${params.id}`, Dog),
		api.get(`/dogs/${params.id}/health-notes`, HealthNotes)
	]);
	return { dog: found(dog), healthNotes: notes.ok ? notes.data.healthNotes : null };
}
