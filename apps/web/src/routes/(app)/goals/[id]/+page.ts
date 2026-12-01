// One training goal (ui.md §4.5, D52): its stage, where, the dog's latest practice of the exercise
// and its history. Another household's goal is the 404 page (§4.4).
import { Goal } from '@toe-beans/contracts';
import { found } from '#lib/api-client/found.js';
import { createApiClient } from '#lib/api-client/index.js';

export async function load({ fetch, params }) {
	return { goal: found(await createApiClient(fetch).get(`/goals/${params.id}`, Goal)) };
}
