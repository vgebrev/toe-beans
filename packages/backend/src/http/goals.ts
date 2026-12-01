// Training goals (architecture D52, FR-11): /api/v1/dogs/:id/goals lists and sets a dog's goals,
// /api/v1/goals?exercise=… lists every dog's goal for an exercise, and /api/v1/goals/:id reads,
// changes and deletes one. Someone with no household gets a 404, as if they'd asked for another
// household's goal (§4.4).
import {
	CreateGoal,
	UpdateGoal,
	type Goal as GoalDto,
	type Goals as GoalsDto
} from '@toe-beans/contracts';
import type { Viewer } from '../application/auth/auth.js';
import type { GoalView, Goals } from '../application/goals/goals.js';
import { etag, versionFromIfMatch } from './etag.js';
import { isMember, noHousehold } from './member.js';
import { errorResponse, json, noContent, respond, type HttpResponse } from './response.js';
import { parseInput } from './validation.js';

export interface GoalsHttp {
	listForDog(viewer: Viewer, input: { dogId: string }): Promise<HttpResponse>;
	listForExercise(viewer: Viewer, input: { exerciseId: string | null }): Promise<HttpResponse>;
	create(viewer: Viewer, input: { dogId: string; body: unknown }): Promise<HttpResponse>;
	get(viewer: Viewer, input: { id: string }): Promise<HttpResponse>;
	update(
		viewer: Viewer,
		input: { id: string; ifMatch: string | null; body: unknown }
	): Promise<HttpResponse>;
	remove(viewer: Viewer, input: { id: string; ifMatch: string | null }): Promise<HttpResponse>;
}

export const goalDto = ({
	goal,
	dog,
	exercise,
	successCriteria,
	recent,
	name
}: GoalView): GoalDto => ({
	id: goal.id,
	dog,
	exercise: {
		id: goal.exerciseId,
		title: exercise?.title ?? null,
		own: exercise?.own ?? false,
		archived: exercise?.archived ?? false,
		...(successCriteria && { successCriteria })
	},
	stage: goal.stage,
	...(goal.context && { context: goal.context }),
	...(goal.ended && {
		ended: { as: goal.ended.as, at: goal.ended.at.toISOString(), by: name(goal.ended.by) }
	}),
	history: goal.history
		.map((h) => ({
			at: h.at.toISOString(),
			by: name(h.by),
			event: h.event,
			stage: h.stage,
			...(h.context && { context: h.context })
		}))
		.reverse(),
	recent: recent.map((l) => ({
		id: l.id,
		practisedAt: l.practisedAt.toISOString(),
		outcome: l.outcome,
		by: name(l.caregiverId),
		...(l.notes && { notes: l.notes })
	})),
	updatedAt: goal.updatedAt.toISOString(),
	etag: etag(goal.version)
});

const respondWith = (status: number) => (view: GoalView) =>
	json(goalDto(view), status, { etag: etag(view.goal.version) });

export function createGoalsHttp(goals: Goals): GoalsHttp {
	return {
		async listForDog(viewer, { dogId }) {
			if (!isMember(viewer)) return noHousehold();
			const listed = await goals.listForDog(viewer.member, dogId);
			return respond(listed, (views) => json({ goals: views.map(goalDto) } satisfies GoalsDto));
		},
		async listForExercise(viewer, { exerciseId }) {
			if (!isMember(viewer)) return noHousehold();
			const views = exerciseId ? await goals.listForExercise(viewer.member, exerciseId) : [];
			return json({ goals: views.map(goalDto) } satisfies GoalsDto);
		},
		async create(viewer, { dogId, body }) {
			if (!isMember(viewer)) return noHousehold();
			const input = parseInput(CreateGoal, body);
			if (!input.ok) return errorResponse(input.error);
			return respond(await goals.create(viewer.member, dogId, input.value), respondWith(201));
		},
		async get(viewer, { id }) {
			if (!isMember(viewer)) return noHousehold();
			return respond(await goals.get(viewer.member, id), respondWith(200));
		},
		async update(viewer, { id, ifMatch, body }) {
			if (!isMember(viewer)) return noHousehold();
			const parsed = parseInput(UpdateGoal, body);
			if (!parsed.ok) return errorResponse(parsed.error);
			const expected = versionFromIfMatch(ifMatch);
			if (!expected.ok) return errorResponse(expected.error);
			const updated = await goals.update(viewer.member, {
				id,
				expectedVersion: expected.value,
				changes: parsed.value
			});
			return respond(updated, respondWith(200));
		},
		async remove(viewer, { id, ifMatch }) {
			if (!isMember(viewer)) return noHousehold();
			const expected = versionFromIfMatch(ifMatch);
			if (!expected.ok) return errorResponse(expected.error);
			const removed = await goals.remove(viewer.member, { id, expectedVersion: expected.value });
			return respond(removed, () => noContent());
		}
	};
}
