// Every dog's goal for one exercise, for the exercise's page: /api/v1/goals?exercise=… (D52).
import { backend } from '#lib/server/backend.js';
import { toResponse, unauthenticated } from '#lib/server/respond.js';

export async function GET({ locals, url }) {
	if (!locals.viewer) return unauthenticated();
	return toResponse(
		await backend().http.goals.listForExercise(locals.viewer, {
			exerciseId: url.searchParams.get('exercise')
		})
	);
}
