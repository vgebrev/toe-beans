// One dog's profile (ui.md §4.5), with its care records and the household's contacts (D51).
// Another household's dog is the same 404 as a missing one (§4.4).
import { Contacts, Dog, HealthNotes, Weights } from '@toe-beans/contracts';
import { found } from '#lib/api-client/found.js';
import { createApiClient } from '#lib/api-client/index.js';

export async function load({ fetch, params }) {
	const api = createApiClient(fetch);
	const [dog, weights, notes, contacts] = await Promise.all([
		api.get(`/dogs/${params.id}`, Dog),
		api.get(`/dogs/${params.id}/weights`, Weights),
		api.get(`/dogs/${params.id}/health-notes`, HealthNotes),
		api.get('/contacts', Contacts)
	]);
	return {
		dog: found(dog),
		weights: weights.ok ? weights.data.weights : null,
		healthNotes: notes.ok ? notes.data.healthNotes : null,
		contacts: contacts.ok ? contacts.data.contacts : null
	};
}
