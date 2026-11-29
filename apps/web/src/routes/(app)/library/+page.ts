// The exercise library (ui.md §4.6), filtered by `?area=` so a choice is a link that survives
// reloads: a skill area, or `own` for the household's own exercises (architecture D49).
import { Exercises } from '@toe-beans/contracts';
import { createApiClient } from '#lib/api-client/index.js';
import { skillAreaParam } from '#lib/exercises/skill-areas.js';

export async function load({ fetch, url }) {
	const exercises = await createApiClient(fetch).get('/exercises', Exercises);
	const area = url.searchParams.get('area');
	return {
		exercises: exercises.ok ? exercises.data.exercises : null,
		own: exercises.ok ? exercises.data.own : [],
		area: skillAreaParam(area),
		ownOnly: area === 'own'
	};
}
