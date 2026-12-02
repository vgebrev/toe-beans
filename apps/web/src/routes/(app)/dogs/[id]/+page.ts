// One dog's profile (ui.md §4.5), with its last 7 days (D53), its training goals and the exercises
// to set one for (D52), its starter plan (D54), its care records and the household's contacts (D51).
// Another household's dog is the same 404 as a missing one (§4.4).
import {
	Contacts,
	Dog,
	Exercises,
	Goals,
	HealthNotes,
	LastSevenDays,
	StarterPlan,
	Weights
} from '@toe-beans/contracts';
import { found } from '#lib/api-client/found.js';
import { createApiClient } from '#lib/api-client/index.js';

export async function load({ fetch, params }) {
	const api = createApiClient(fetch);
	const [dog, lastSevenDays, goals, plan, exercises, weights, notes, contacts] = await Promise.all([
		api.get(`/dogs/${params.id}`, Dog),
		api.get(`/dogs/${params.id}/last-7-days`, LastSevenDays),
		api.get(`/dogs/${params.id}/goals`, Goals),
		api.get(`/dogs/${params.id}/starter-plan`, StarterPlan),
		api.get('/exercises', Exercises),
		api.get(`/dogs/${params.id}/weights`, Weights),
		api.get(`/dogs/${params.id}/health-notes`, HealthNotes),
		api.get('/contacts', Contacts)
	]);
	return {
		dog: found(dog),
		lastSevenDays: lastSevenDays.ok ? lastSevenDays.data : null,
		goals: goals.ok ? goals.data.goals : null,
		starterPlan: plan.ok ? plan.data : null,
		exercises: exercises.ok ? exercises.data : null,
		weights: weights.ok ? weights.data.weights : null,
		healthNotes: notes.ok ? notes.data.healthNotes : null,
		contacts: contacts.ok ? contacts.data.contacts : null
	};
}
