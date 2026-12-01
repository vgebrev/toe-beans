// One exercise (ui.md §4.6): the library's instructions, or one of the household's own (D49). An
// unknown ID, or another household's, is a 404 page. The list is for the edit sheet, to point at
// the exercise a clashing name belongs to; the goals are *Progress*'s (D52).
import { ExerciseDetail, Exercises, Goals } from '@toe-beans/contracts';
import { found } from '#lib/api-client/found.js';
import { createApiClient } from '#lib/api-client/index.js';

export async function load({ fetch, params }) {
	const api = createApiClient(fetch);
	const [exercise, all, goals] = await Promise.all([
		api.get(`/exercises/${params.id}`, ExerciseDetail),
		api.get('/exercises', Exercises),
		api.get(`/goals?exercise=${encodeURIComponent(params.id)}`, Goals)
	]);
	return {
		exercise: found(exercise),
		library: all.ok ? all.data.exercises : [],
		own: all.ok ? all.data.own : [],
		/** Every dog's goal for it, for *Progress* (D52). */
		goals: goals.ok ? goals.data.goals : null
	};
}
